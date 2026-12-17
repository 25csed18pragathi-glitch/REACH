"""Atomic, transaction-safe Resource Allocation service."""

from datetime import datetime, timezone
import json

from fastapi import HTTPException, status
from sqlalchemy import case, update
from sqlalchemy.orm import Session, joinedload

from app.models.donation import Donation
from app.models.matching import ReceiverRequirement, ResourceAllocation
from app.models.request import DonationRequest
from app.models.user import ReceiverPreference, User
from app.services.geo import haversine_distance_km
from app.services.matching_engine import (
    compute_match_score,
    evaluate_eligibility,
    resolve_receiver_context,
)
from app.services.notification_service import create_notification


def allocate_resource(
    db: Session,
    *,
    actor: User,
    donation_id: str,
    receiver_id: str,
    allocated_quantity: float,
    request_id: str | None = None,
    requirement_id: str | None = None,
    idempotency_key: str | None = None,
    notes: str | None = None,
) -> ResourceAllocation:
    """Atomically allocate partial or full donation quantity inside a DB transaction."""
    if allocated_quantity <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Allocation quantity must be greater than zero.",
        )

    # 1. Idempotency check
    if idempotency_key:
        dup_key = (
            db.query(ResourceAllocation)
            .filter(ResourceAllocation.idempotency_key == idempotency_key)
            .first()
        )
        if dup_key is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate allocation request detected.",
            )

    # 2. Load donation & receiver
    donation = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .filter(Donation.id == donation_id)
        .first()
    )
    if not donation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation not found.",
        )

    if actor.role != "admin" and donation.donor_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the donation owner or an admin can allocate this resource.",
        )

    receiver = (
        db.query(User)
        .options(
            joinedload(User.receiver_preference),
            joinedload(User.requirements),
        )
        .filter(User.id == receiver_id, User.role == "receiver")
        .first()
    )
    if not receiver:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target receiver account not found.",
        )

    # 3. Validate eligibility & prevent expired / out-of-radius / duplicate allocation
    pref: ReceiverPreference | None = receiver.receiver_preference
    radius_km = float(pref.preferred_radius_km if pref else 50)
    allowed_cats = (
        set(json.loads(pref.required_categories))
        if pref and pref.required_categories
        else {"Food", "Clothes", "Essentials"}
    )

    eligible, fail_reason, distance_km = evaluate_eligibility(
        donation=donation,
        receiver_lat=receiver.lat,
        receiver_lng=receiver.lng,
        radius_km=max(radius_km, 50.0) if request_id else radius_km,
        allowed_categories=allowed_cats if not request_id else set(),
        collection_ready=pref.collection_ready if pref else True,
    )
    if not eligible:
        reason_messages = {
            "expired": "Cannot allocate an expired donation.",
            "zero_quantity": "No remaining quantity left to allocate.",
            "unavailable_status": f"Donation status '{donation.status}' does not allow allocation.",
            "outside_radius": f"Receiver is {distance_km} km away, outside their {int(radius_km)} km radius.",
            "category_mismatch": f"Donation category '{donation.category}' does not match receiver needs.",
            "collection_unfeasible": "Receiver is not collection-ready before pickup deadline.",
        }
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=reason_messages.get(
                fail_reason or "", "Donation is not eligible for allocation."
            ),
        )

    # Duplicate request / active allocation checks
    linked_request: DonationRequest | None = None
    if request_id:
        linked_request = (
            db.query(DonationRequest)
            .filter(DonationRequest.id == request_id)
            .first()
        )
        if not linked_request:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Linked donation request not found.",
            )
        if (
            linked_request.donation_id != donation.id
            or linked_request.receiver_id != receiver.id
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Linked request does not match donation and receiver.",
            )
        existing_for_req = (
            db.query(ResourceAllocation)
            .filter(ResourceAllocation.request_id == request_id)
            .first()
        )
        if existing_for_req or linked_request.status in ("Approved", "In Transit", "Fulfilled"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This request has already been allocated.",
            )
    else:
        existing_active = (
            db.query(ResourceAllocation)
            .filter(
                ResourceAllocation.donation_id == donation.id,
                ResourceAllocation.receiver_id == receiver.id,
                ResourceAllocation.status.in_(["Allocated", "In Transit"]),
            )
            .first()
        )
        if existing_active is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An active allocation already exists for this receiver and donation.",
            )

    # Resolve requirement & compute transparent score snapshot
    (
        req_qty,
        urgency,
        beneficiaries,
        collection_ready,
        submitted_at,
        matched_req_id,
    ) = resolve_receiver_context(
        receiver=receiver,
        pref=pref,
        requirements=list(receiver.requirements),
        category=donation.category,
    )
    effective_requirement_id = requirement_id or matched_req_id
    effective_requested_qty = (
        linked_request.requested_quantity if linked_request else req_qty
    )

    score, _, reasons = compute_match_score(
        donation=donation,
        distance_km=distance_km,
        radius_km=radius_km,
        required_quantity=effective_requested_qty,
        urgency=urgency,
        beneficiaries_count=beneficiaries,
        collection_ready=collection_ready,
        submitted_at=submitted_at,
    )

    # 4. Atomic conditional inventory decrement inside transaction
    try:
        stmt = (
            update(Donation)
            .where(
                Donation.id == donation.id,
                Donation.status == "Available",
                Donation.remaining_quantity >= allocated_quantity,
            )
            .values(
                remaining_quantity=Donation.remaining_quantity - allocated_quantity,
                status=case(
                    (Donation.remaining_quantity - allocated_quantity <= 0, "Reserved"),
                    else_=Donation.status,
                ),
            )
        )
        result = db.execute(stmt)
        if result.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Insufficient remaining quantity or concurrent allocation "
                    "occurred. Please refresh and try again."
                ),
            )

        allocation = ResourceAllocation(
            donation_id=donation.id,
            receiver_id=receiver.id,
            request_id=linked_request.id if linked_request else None,
            requirement_id=effective_requirement_id,
            allocated_by_id=actor.id,
            requested_quantity=effective_requested_qty,
            allocated_quantity=allocated_quantity,
            distance_km=haversine_distance_km(
                receiver.lat, receiver.lng, donation.lat, donation.lng
            ),
            match_score=score,
            match_reasons=json.dumps(reasons),
            status="Allocated",
            idempotency_key=idempotency_key,
            notes=notes.strip() if notes else None,
        )
        db.add(allocation)

        # Update linked DonationRequest if provided
        if linked_request is not None:
            linked_request.allocated_quantity = allocated_quantity
            linked_request.status = "Approved"
            linked_request.updated_at = datetime.now(timezone.utc)

        # Update ReceiverRequirement progress if present
        if effective_requirement_id:
            req_row = (
                db.query(ReceiverRequirement)
                .filter(ReceiverRequirement.id == effective_requirement_id)
                .first()
            )
            if req_row is not None:
                req_row.fulfilled_quantity = min(
                    req_row.required_quantity,
                    req_row.fulfilled_quantity + allocated_quantity,
                )
                req_row.status = (
                    "Fulfilled"
                    if req_row.fulfilled_quantity >= req_row.required_quantity
                    else "Partially Fulfilled"
                )

        db.flush()

        # Emit deduplicated notifications to both receiver and donor
        create_notification(
            db,
            user_id=receiver.id,
            event_type="ALLOCATION_SUCCESS",
            title="Resource Allocated",
            message=(
                f"{allocated_quantity:g} {donation.unit} of '{donation.title}' "
                f"has been allocated to your organization."
            ),
            related_entity_id=allocation.id,
            dedupe_key=f"alloc:{allocation.id}:receiver",
        )
        create_notification(
            db,
            user_id=donation.donor_id,
            event_type="ALLOCATION_SUCCESS",
            title="Allocation Confirmed",
            message=(
                f"Allocated {allocated_quantity:g} {donation.unit} of '{donation.title}' "
                f"to {receiver.organization or receiver.name}."
            ),
            related_entity_id=allocation.id,
            dedupe_key=f"alloc:{allocation.id}:donor",
        )

        db.commit()
        db.refresh(allocation)
        return allocation
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Allocation transaction failed and was rolled back.",
        ) from exc


def restore_allocation_inventory(
    db: Session,
    *,
    allocation: ResourceAllocation | None = None,
    request: DonationRequest | None = None,
) -> float:
    """Safely restore donation remaining_quantity and receiver requirement progress on cancellation/rejection.

    Returns the quantity restored (0.0 if already cancelled, completed, or never allocated).
    Does not commit; caller owns the surrounding transaction.
    """
    alloc = allocation
    req = request

    if alloc is None and req is not None:
        alloc = (
            db.query(ResourceAllocation)
            .filter(ResourceAllocation.request_id == req.id)
            .first()
        )
    if req is None and alloc is not None and alloc.request_id:
        req = (
            db.query(DonationRequest)
            .filter(DonationRequest.id == alloc.request_id)
            .first()
        )

    now = datetime.now(timezone.utc)

    if alloc is not None:
        # Never restore inventory for completed or already-cancelled allocations
        if alloc.status in ("Completed", "Cancelled") or alloc.delivery_status == "Completed":
            return 0.0

        restore_qty = max(0.0, float(alloc.allocated_quantity or 0.0))
        donation = alloc.donation or (
            db.query(Donation).filter(Donation.id == alloc.donation_id).first()
        )
        if donation is not None and restore_qty > 0:
            donation.remaining_quantity = min(
                donation.quantity, donation.remaining_quantity + restore_qty
            )
            if donation.status == "Reserved" and donation.remaining_quantity > 0:
                donation.status = "Available"

        if alloc.requirement_id and restore_qty > 0:
            req_row = (
                db.query(ReceiverRequirement)
                .filter(ReceiverRequirement.id == alloc.requirement_id)
                .first()
            )
            if req_row is not None:
                req_row.fulfilled_quantity = max(
                    0.0, req_row.fulfilled_quantity - restore_qty
                )
                if req_row.fulfilled_quantity <= 0:
                    req_row.status = "Open"
                elif req_row.fulfilled_quantity < req_row.required_quantity:
                    req_row.status = "Partially Fulfilled"
                else:
                    req_row.status = "Fulfilled"

        alloc.status = "Cancelled"
        alloc.delivery_status = "Cancelled"
        alloc.updated_at = now

        if req is not None and req.status != "Fulfilled":
            req.allocated_quantity = None
            req.status = "Rejected"
            req.delivery_status = "Cancelled"
            req.updated_at = now

        return restore_qty

    if req is not None:
        # Only standalone requests that actually deducted inventory should restore it
        if req.status not in ("Approved", "In Transit"):
            if req.status == "Pending":
                req.status = "Rejected"
                req.delivery_status = "Cancelled"
                req.updated_at = now
            return 0.0

        restore_qty = max(0.0, float(req.allocated_quantity or 0.0))
        donation = req.donation or (
            db.query(Donation).filter(Donation.id == req.donation_id).first()
        )
        if donation is not None and restore_qty > 0:
            donation.remaining_quantity = min(
                donation.quantity, donation.remaining_quantity + restore_qty
            )
            if donation.status == "Reserved" and donation.remaining_quantity > 0:
                donation.status = "Available"

        req.allocated_quantity = None
        req.status = "Rejected"
        req.delivery_status = "Cancelled"
        req.updated_at = now
        return restore_qty

    return 0.0
