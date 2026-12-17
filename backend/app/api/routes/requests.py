"""Resource request creation, tracking, and allocation status transitions."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.security import require_roles
from app.db.session import get_db
from app.models.donation import Donation
from app.models.matching import ResourceAllocation
from app.models.request import DonationRequest
from app.models.user import User
from app.schemas.request import (
    DonationRequestOut,
    RequestCreate,
    RequestStatusUpdate,
)
from app.services.allocation_service import allocate_resource
from app.services.matching_engine import get_effective_expiry
from app.services.notification_service import create_notification
from app.services.serializers import serialize_request

router = APIRouter(prefix="/requests", tags=["requests"])


@router.get("/my", response_model=list[DonationRequestOut])
def get_my_requests(
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> list[DonationRequestOut]:
    """List resource requests submitted by the current receiver (or all for admin)."""
    query = (
        db.query(DonationRequest)
        .options(
            joinedload(DonationRequest.donation).joinedload(Donation.donor),
            joinedload(DonationRequest.receiver),
        )
        .order_by(DonationRequest.created_at.desc())
    )
    if current_user.role != "admin":
        query = query.filter(DonationRequest.receiver_id == current_user.id)
    return [serialize_request(r) for r in query.all()]


@router.post(
    "",
    response_model=DonationRequestOut,
    status_code=status.HTTP_201_CREATED,
)
def create_request(
    payload: RequestCreate,
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> DonationRequestOut:
    """Create a full or partial quantity request for an available donation."""
    donation = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .filter(Donation.id == payload.donationId)
        .first()
    )
    if not donation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation not found.",
        )

    if get_effective_expiry(donation) <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This donation has expired and can no longer be requested.",
        )

    if donation.status != "Available" or donation.remaining_quantity <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This donation is no longer available for requests.",
        )

    duplicate = (
        db.query(DonationRequest)
        .filter(
            DonationRequest.donation_id == donation.id,
            DonationRequest.receiver_id == current_user.id,
            DonationRequest.status.in_(["Pending", "Approved", "In Transit"]),
        )
        .first()
    )
    if duplicate is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an active request for this donation.",
        )

    if payload.requestedQuantity > donation.remaining_quantity:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Requested quantity exceeds remaining inventory "
                f"({donation.remaining_quantity} {donation.unit})."
            ),
        )

    req = DonationRequest(
        donation_id=donation.id,
        receiver_id=current_user.id,
        requested_quantity=payload.requestedQuantity,
        notes=payload.notes.strip() if payload.notes else None,
        status="Pending",
    )
    db.add(req)
    db.flush()

    create_notification(
        db,
        user_id=donation.donor_id,
        event_type="NEW_REQUEST",
        title="New Resource Request",
        message=(
            f"{current_user.organization or current_user.name} requested "
            f"{payload.requestedQuantity:g} {donation.unit} of '{donation.title}'."
        ),
        related_entity_id=req.id,
        dedupe_key=f"new_req:{req.id}",
    )

    db.commit()
    db.refresh(req)
    return serialize_request(req)


@router.patch("/{request_id}/status", response_model=DonationRequestOut)
def update_request_status(
    request_id: str,
    payload: RequestStatusUpdate,
    current_user: User = Depends(require_roles("donor", "volunteer", "admin")),
    db: Session = Depends(get_db),
) -> DonationRequestOut:
    """Update request status with role-based permissions and atomic inventory allocation."""
    req = (
        db.query(DonationRequest)
        .options(
            joinedload(DonationRequest.donation).joinedload(Donation.donor),
            joinedload(DonationRequest.receiver),
        )
        .filter(DonationRequest.id == request_id)
        .first()
    )
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation request not found.",
        )

    donation = req.donation
    next_status = payload.status
    prev_status = req.status

    if current_user.role == "donor":
        if donation.donor_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only manage requests for your own donations.",
            )
        if next_status not in ("Approved", "Rejected", "Fulfilled"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Donors can only set status to Approved, Rejected, or Fulfilled.",
            )
    elif current_user.role == "volunteer":
        allowed_volunteer_transitions = {
            ("Approved", "In Transit"),
            ("In Transit", "Fulfilled"),
        }
        if (prev_status, next_status) not in allowed_volunteer_transitions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "Volunteers can only transition Approved -> In Transit "
                    "or In Transit -> Fulfilled."
                ),
            )

    if next_status == "Approved" and prev_status == "Pending":
        allocate_resource(
            db,
            actor=current_user,
            donation_id=donation.id,
            receiver_id=req.receiver_id,
            allocated_quantity=req.requested_quantity,
            request_id=req.id,
            notes=req.notes,
        )
        create_notification(
            db,
            user_id=req.receiver_id,
            event_type="REQUEST_ACCEPTED",
            title="Request Approved",
            message=(
                f"Your request for {req.requested_quantity:g} {donation.unit} "
                f"of '{donation.title}' was approved."
            ),
            related_entity_id=req.id,
            dedupe_key=f"req_status:{req.id}:Approved",
        )
        db.commit()
        db.refresh(req)
        return serialize_request(req)

    if next_status == "Rejected":
        if prev_status in ("Approved", "In Transit"):
            restored = req.allocated_quantity or req.requested_quantity
            donation.remaining_quantity = min(
                donation.quantity, donation.remaining_quantity + restored
            )
            if donation.status == "Reserved" and donation.remaining_quantity > 0:
                donation.status = "Available"
            req.allocated_quantity = None
            linked_alloc = (
                db.query(ResourceAllocation)
                .filter(ResourceAllocation.request_id == req.id)
                .first()
            )
            if linked_alloc is not None:
                linked_alloc.status = "Cancelled"

        create_notification(
            db,
            user_id=req.receiver_id,
            event_type="REQUEST_REJECTED",
            title="Request Declined",
            message=(
                f"Your request for '{donation.title}' could not be fulfilled."
            ),
            related_entity_id=req.id,
            dedupe_key=f"req_status:{req.id}:Rejected",
        )

    elif next_status == "In Transit":
        linked_alloc = (
            db.query(ResourceAllocation)
            .filter(ResourceAllocation.request_id == req.id)
            .first()
        )
        if linked_alloc is not None:
            linked_alloc.status = "In Transit"

    elif next_status == "Fulfilled":
        if req.allocated_quantity is None:
            allocate_resource(
                db,
                actor=current_user,
                donation_id=donation.id,
                receiver_id=req.receiver_id,
                allocated_quantity=req.requested_quantity,
                request_id=req.id,
                notes=req.notes,
            )
        linked_alloc = (
            db.query(ResourceAllocation)
            .filter(ResourceAllocation.request_id == req.id)
            .first()
        )
        if linked_alloc is not None:
            linked_alloc.status = "Completed"
        if donation.remaining_quantity == 0:
            donation.status = "Picked Up"

    req.status = next_status
    db.commit()
    db.refresh(req)
    return serialize_request(req)
