"""Shared Volunteer Management & Delivery coordination service."""

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.donation import Donation
from app.models.matching import ResourceAllocation
from app.models.request import DonationRequest
from app.models.user import User
from app.services.allocation_service import restore_allocation_inventory
from app.services.geo import (
    build_osm_navigation_url,
    estimate_travel_minutes,
    haversine_distance_km,
    mask_coordinates_for_privacy,
    mask_location_for_privacy,
)
from app.services.notification_service import create_notification

DELIVERY_STATUSES = (
    "Assigned",
    "Accepted",
    "Pickup In Progress",
    "Picked Up",
    "In Transit",
    "Delivered",
    "Completed",
    "Failed",
    "Cancelled",
)

COMPLETED_DELIVERY_STATUSES = {"Completed", "Delivered"}

ACTIVE_DELIVERY_STATUSES = {
    "Assigned",
    "Accepted",
    "Pickup In Progress",
    "Picked Up",
    "In Transit",
}


def derive_delivery_status(
    *,
    explicit_delivery_status: str | None,
    parent_status: str,
    assigned_volunteer_id: str | None,
) -> str:
    """Resolve canonical delivery status from explicit delivery state or parent workflow status."""
    if explicit_delivery_status:
        return explicit_delivery_status
    if parent_status in ("Fulfilled", "Completed"):
        return "Completed"
    if parent_status == "In Transit":
        return "In Transit"
    if parent_status in ("Rejected", "Cancelled"):
        return "Cancelled"
    if assigned_volunteer_id:
        return "Assigned"
    return "Assigned" if parent_status in ("Approved", "Allocated") else "Assigned"


def sync_request_delivery_transition(
    db: Session,
    req: DonationRequest,
    next_status: str,
    actor: User,
) -> None:
    """Synchronize DonationRequest and linked ResourceAllocation delivery state."""
    linked_alloc = (
        db.query(ResourceAllocation)
        .filter(ResourceAllocation.request_id == req.id)
        .first()
    )

    if actor.role == "volunteer" and not req.assigned_volunteer_id:
        req.assigned_volunteer_id = actor.id

    if next_status == "In Transit":
        req.delivery_status = "In Transit"
        if linked_alloc is not None:
            linked_alloc.status = "In Transit"
            linked_alloc.delivery_status = "In Transit"
            if req.assigned_volunteer_id and not linked_alloc.assigned_volunteer_id:
                linked_alloc.assigned_volunteer_id = req.assigned_volunteer_id
    elif next_status == "Fulfilled":
        req.delivery_status = "Completed"
        if linked_alloc is not None:
            linked_alloc.status = "Completed"
            linked_alloc.delivery_status = "Completed"
            if req.assigned_volunteer_id and not linked_alloc.assigned_volunteer_id:
                linked_alloc.assigned_volunteer_id = req.assigned_volunteer_id
    elif next_status == "Rejected":
        req.delivery_status = "Cancelled"
        if linked_alloc is not None:
            linked_alloc.status = "Cancelled"
            linked_alloc.delivery_status = "Cancelled"


def _build_delivery_record(
    *,
    delivery_id: str,
    source_type: str,
    source_id: str,
    donation: Donation | None,
    receiver: User | None,
    volunteer: User | None,
    quantity: float,
    parent_status: str,
    explicit_delivery_status: str | None,
    delivery_notes: str | None,
    distance_km: float | None,
    created_at: datetime,
    updated_at: datetime,
    request_id: str | None = None,
    allocation_id: str | None = None,
    live_location_enabled: bool = False,
    volunteer_lat: float | None = None,
    volunteer_lng: float | None = None,
    volunteer_location_updated_at: datetime | None = None,
) -> dict:
    donor = donation.donor if donation else None
    computed_distance = distance_km
    if computed_distance is None and donation and receiver:
        computed_distance = haversine_distance_km(
            donation.lat, donation.lng, receiver.lat, receiver.lng
        )

    effective_status = derive_delivery_status(
        explicit_delivery_status=explicit_delivery_status,
        parent_status=parent_status,
        assigned_volunteer_id=volunteer.id if volunteer else None,
    )

    p_lat = donation.lat if donation else 12.9716
    p_lng = donation.lng if donation else 77.5946
    d_lat = receiver.lat if receiver else 12.9716
    d_lng = receiver.lng if receiver else 77.5946
    dist_val = computed_distance or 0.0

    is_live_active = (
        live_location_enabled
        and effective_status in ACTIVE_DELIVERY_STATUSES
        and volunteer_lat is not None
        and volunteer_lng is not None
    )

    return {
        "id": delivery_id,
        "sourceType": source_type,
        "sourceId": source_id,
        "allocationId": allocation_id,
        "requestId": request_id,
        "donationId": donation.id if donation else "",
        "donationTitle": donation.title if donation else "Donation",
        "donationCategory": donation.category if donation else "Essentials",
        "quantity": quantity,
        "unit": donation.unit if donation else "units",
        "donorId": donation.donor_id if donation else "",
        "donorName": (donor.organization or donor.name) if donor else "Community Donor",
        "pickupLocation": donation.location if donation else "",
        "approximatePickupLocation": mask_location_for_privacy(
            donation.location if donation else None
        ),
        "pickupCoordinates": {
            "lat": p_lat,
            "lng": p_lng,
        },
        "receiverId": receiver.id if receiver else "",
        "receiverName": (
            (receiver.organization or receiver.name) if receiver else "Community Receiver"
        ),
        "deliveryLocation": (receiver.address or "Bengaluru") if receiver else "",
        "approximateDeliveryLocation": mask_location_for_privacy(
            receiver.address if receiver else None
        ),
        "deliveryCoordinates": {
            "lat": d_lat,
            "lng": d_lng,
        },
        "distanceKm": dist_val,
        "estimatedMinutes": estimate_travel_minutes(dist_val),
        "navigationUrl": build_osm_navigation_url(p_lat, p_lng, d_lat, d_lng),
        "assignedVolunteerId": volunteer.id if volunteer else None,
        "assignedVolunteerName": volunteer.name if volunteer else None,
        "assignedVolunteerPhone": volunteer.phone if volunteer else None,
        "liveLocationEnabled": bool(
            live_location_enabled and effective_status in ACTIVE_DELIVERY_STATUSES
        ),
        "volunteerCoordinates": (
            {"lat": volunteer_lat, "lng": volunteer_lng} if is_live_active else None
        ),
        "volunteerLocationUpdatedAt": (
            volunteer_location_updated_at.isoformat()
            if is_live_active and volunteer_location_updated_at
            else None
        ),
        "deliveryStatus": effective_status,
        "workflowStatus": parent_status,
        "deliveryNotes": delivery_notes,
        "createdAt": created_at.isoformat(),
        "updatedAt": updated_at.isoformat(),
    }


def list_all_deliveries(
    db: Session,
    *,
    delivery_status: str | None = None,
    volunteer_id: str | None = None,
) -> list[dict]:
    """Collect unified delivery records from allocations and standalone approved requests."""
    allocations = (
        db.query(ResourceAllocation)
        .options(
            joinedload(ResourceAllocation.donation).joinedload(Donation.donor),
            joinedload(ResourceAllocation.receiver),
            joinedload(ResourceAllocation.assigned_volunteer),
            joinedload(ResourceAllocation.request),
        )
        .order_by(ResourceAllocation.updated_at.desc())
        .all()
    )

    seen_request_ids: set[str] = set()
    deliveries: list[dict] = []

    for alloc in allocations:
        if alloc.request_id:
            seen_request_ids.add(alloc.request_id)
        req_obj = alloc.request
        volunteer = alloc.assigned_volunteer or (
            req_obj.assigned_volunteer if req_obj else None
        )
        explicit_status = alloc.delivery_status or (
            req_obj.delivery_status if req_obj else None
        )
        notes = alloc.delivery_notes or (req_obj.delivery_notes if req_obj else alloc.notes)
        record = _build_delivery_record(
            delivery_id=f"alloc:{alloc.id}",
            source_type="allocation",
            source_id=alloc.id,
            allocation_id=alloc.id,
            request_id=alloc.request_id,
            donation=alloc.donation,
            receiver=alloc.receiver,
            volunteer=volunteer,
            quantity=alloc.allocated_quantity,
            parent_status=alloc.status,
            explicit_delivery_status=explicit_status,
            delivery_notes=notes,
            distance_km=alloc.distance_km,
            created_at=alloc.created_at,
            updated_at=alloc.updated_at,
            live_location_enabled=bool(
                alloc.live_location_enabled
                or (req_obj.live_location_enabled if req_obj else False)
            ),
            volunteer_lat=(
                alloc.volunteer_lat
                if alloc.volunteer_lat is not None
                else (req_obj.volunteer_lat if req_obj else None)
            ),
            volunteer_lng=(
                alloc.volunteer_lng
                if alloc.volunteer_lng is not None
                else (req_obj.volunteer_lng if req_obj else None)
            ),
            volunteer_location_updated_at=(
                alloc.volunteer_location_updated_at
                or (req_obj.volunteer_location_updated_at if req_obj else None)
            ),
        )
        deliveries.append(record)

    standalone_requests = (
        db.query(DonationRequest)
        .options(
            joinedload(DonationRequest.donation).joinedload(Donation.donor),
            joinedload(DonationRequest.receiver),
            joinedload(DonationRequest.assigned_volunteer),
        )
        .filter(
            DonationRequest.status.in_(["Approved", "In Transit", "Fulfilled", "Rejected"])
        )
        .order_by(DonationRequest.updated_at.desc())
        .all()
    )

    for req in standalone_requests:
        if req.id in seen_request_ids:
            continue
        # Only expose rejected requests as cancelled deliveries if a volunteer/delivery existed
        if req.status == "Rejected" and not (
            req.assigned_volunteer_id or req.delivery_status
        ):
            continue
        record = _build_delivery_record(
            delivery_id=f"req:{req.id}",
            source_type="request",
            source_id=req.id,
            request_id=req.id,
            donation=req.donation,
            receiver=req.receiver,
            volunteer=req.assigned_volunteer,
            quantity=req.allocated_quantity or req.requested_quantity,
            parent_status=req.status,
            explicit_delivery_status=req.delivery_status,
            delivery_notes=req.delivery_notes or req.notes,
            distance_km=None,
            created_at=req.created_at,
            updated_at=req.updated_at,
            live_location_enabled=req.live_location_enabled,
            volunteer_lat=req.volunteer_lat,
            volunteer_lng=req.volunteer_lng,
            volunteer_location_updated_at=req.volunteer_location_updated_at,
        )
        deliveries.append(record)

    if delivery_status:
        deliveries = [
            d for d in deliveries if d["deliveryStatus"] == delivery_status
        ]
    if volunteer_id:
        deliveries = [
            d for d in deliveries if d["assignedVolunteerId"] == volunteer_id
        ]

    return deliveries


def _resolve_delivery_targets(
    db: Session, delivery_id: str
) -> tuple[ResourceAllocation | None, DonationRequest | None]:
    """Resolve allocation and/or request ORM rows from a delivery identifier."""
    alloc: ResourceAllocation | None = None
    req: DonationRequest | None = None

    if delivery_id.startswith("alloc:"):
        raw_id = delivery_id.split(":", 1)[1]
        alloc = (
            db.query(ResourceAllocation)
            .options(
                joinedload(ResourceAllocation.donation).joinedload(Donation.donor),
                joinedload(ResourceAllocation.receiver),
                joinedload(ResourceAllocation.assigned_volunteer),
            )
            .filter(ResourceAllocation.id == raw_id)
            .first()
        )
        if alloc and alloc.request_id:
            req = (
                db.query(DonationRequest)
                .options(joinedload(DonationRequest.assigned_volunteer))
                .filter(DonationRequest.id == alloc.request_id)
                .first()
            )
    elif delivery_id.startswith("req:"):
        raw_id = delivery_id.split(":", 1)[1]
        req = (
            db.query(DonationRequest)
            .options(
                joinedload(DonationRequest.donation).joinedload(Donation.donor),
                joinedload(DonationRequest.receiver),
                joinedload(DonationRequest.assigned_volunteer),
            )
            .filter(DonationRequest.id == raw_id)
            .first()
        )
        if req:
            alloc = (
                db.query(ResourceAllocation)
                .options(joinedload(ResourceAllocation.assigned_volunteer))
                .filter(ResourceAllocation.request_id == req.id)
                .first()
            )
    else:
        alloc = (
            db.query(ResourceAllocation)
            .options(
                joinedload(ResourceAllocation.donation).joinedload(Donation.donor),
                joinedload(ResourceAllocation.receiver),
                joinedload(ResourceAllocation.assigned_volunteer),
            )
            .filter(ResourceAllocation.id == delivery_id)
            .first()
        )
        if alloc and alloc.request_id:
            req = (
                db.query(DonationRequest)
                .filter(DonationRequest.id == alloc.request_id)
                .first()
            )
        if alloc is None:
            req = (
                db.query(DonationRequest)
                .options(
                    joinedload(DonationRequest.donation).joinedload(Donation.donor),
                    joinedload(DonationRequest.receiver),
                    joinedload(DonationRequest.assigned_volunteer),
                )
                .filter(DonationRequest.id == delivery_id)
                .first()
            )

    if alloc is None and req is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Delivery record not found.",
        )
    return alloc, req


def assign_volunteer_to_delivery(
    db: Session,
    *,
    delivery_id: str,
    volunteer_id: str,
    notes: str | None = None,
) -> tuple[dict, str | None]:
    """Assign or reassign an active volunteer to a delivery task."""
    volunteer = (
        db.query(User)
        .filter(User.id == volunteer_id, User.role == "volunteer")
        .first()
    )
    if not volunteer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Volunteer account not found.",
        )
    if not volunteer.is_active or volunteer.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot assign an inactive or suspended volunteer.",
        )

    alloc, req = _resolve_delivery_targets(db, delivery_id)
    prev_volunteer_id = (
        (alloc.assigned_volunteer_id if alloc else None)
        or (req.assigned_volunteer_id if req else None)
    )

    current_status = derive_delivery_status(
        explicit_delivery_status=(
            (alloc.delivery_status if alloc else None)
            or (req.delivery_status if req else None)
        ),
        parent_status=(alloc.status if alloc else req.status),  # type: ignore[union-attr]
        assigned_volunteer_id=prev_volunteer_id,
    )
    if current_status in (*COMPLETED_DELIVERY_STATUSES, "Cancelled"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot reassign a delivery that is already {current_status}.",
        )

    now = datetime.now(timezone.utc)
    if alloc is not None:
        alloc.assigned_volunteer_id = volunteer.id
        if not alloc.delivery_status or alloc.delivery_status == "Failed":
            alloc.delivery_status = "Assigned"
        if notes is not None:
            alloc.delivery_notes = notes.strip() or None
        alloc.updated_at = now
    if req is not None:
        req.assigned_volunteer_id = volunteer.id
        if not req.delivery_status or req.delivery_status == "Failed":
            req.delivery_status = "Assigned"
        if notes is not None:
            req.delivery_notes = notes.strip() or None
        req.updated_at = now

    donation = alloc.donation if alloc else req.donation  # type: ignore[union-attr]
    title = donation.title if donation else "Community Resource"
    action_label = "Reassigned" if prev_volunteer_id and prev_volunteer_id != volunteer.id else "Assigned"

    create_notification(
        db,
        user_id=volunteer.id,
        event_type="VOLUNTEER_TASK_ASSIGNED",
        title=f"Delivery Task {action_label}",
        message=f"You have been assigned to deliver '{title}' from {donation.location if donation else 'pickup point'}.",
        related_entity_id=delivery_id,
        dedupe_key=f"vol_assign:{delivery_id}:{volunteer.id}:{int(now.timestamp())}",
    )
    if prev_volunteer_id and prev_volunteer_id != volunteer.id:
        create_notification(
            db,
            user_id=prev_volunteer_id,
            event_type="VOLUNTEER_TASK_REASSIGNED",
            title="Delivery Reassigned",
            message=f"Delivery for '{title}' was reassigned to another volunteer.",
            related_entity_id=delivery_id,
            dedupe_key=f"vol_unassign:{delivery_id}:{prev_volunteer_id}:{int(now.timestamp())}",
        )

    db.commit()
    if alloc:
        db.refresh(alloc)
    if req:
        db.refresh(req)

    all_deliveries = list_all_deliveries(db)
    updated = next(
        (d for d in all_deliveries if d["id"] == delivery_id or d["sourceId"] == (alloc.id if alloc else req.id)),  # type: ignore[union-attr]
        None,
    )
    if updated is None:
        raise HTTPException(status_code=500, detail="Failed to reload delivery.")
    return updated, prev_volunteer_id


def update_delivery_status(
    db: Session,
    *,
    delivery_id: str,
    next_delivery_status: str,
    notes: str | None = None,
) -> tuple[dict, str]:
    """Update delivery workflow status cleanly while keeping parent request/allocation synced."""
    if next_delivery_status not in DELIVERY_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid delivery status '{next_delivery_status}'.",
        )

    alloc, req = _resolve_delivery_targets(db, delivery_id)
    prev_status = derive_delivery_status(
        explicit_delivery_status=(
            (alloc.delivery_status if alloc else None)
            or (req.delivery_status if req else None)
        ),
        parent_status=(alloc.status if alloc else req.status),  # type: ignore[union-attr]
        assigned_volunteer_id=(
            (alloc.assigned_volunteer_id if alloc else None)
            or (req.assigned_volunteer_id if req else None)
        ),
    )

    if prev_status in COMPLETED_DELIVERY_STATUSES and next_delivery_status not in COMPLETED_DELIVERY_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot modify or cancel a delivery that is already {prev_status}.",
        )

    if prev_status == "Cancelled" and next_delivery_status != "Cancelled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot transition a Cancelled delivery back to an active state.",
        )

    now = datetime.now(timezone.utc)
    try:
        if next_delivery_status == "Cancelled":
            if prev_status != "Cancelled":
                restore_allocation_inventory(db, allocation=alloc, request=req)
            if alloc is not None:
                alloc.live_location_enabled = False
                alloc.volunteer_lat = None
                alloc.volunteer_lng = None
                alloc.volunteer_location_updated_at = None
                if notes is not None:
                    alloc.delivery_notes = notes.strip() or None
                alloc.updated_at = now
            if req is not None:
                req.live_location_enabled = False
                req.volunteer_lat = None
                req.volunteer_lng = None
                req.volunteer_location_updated_at = None
                if notes is not None:
                    req.delivery_notes = notes.strip() or None
                req.updated_at = now
        else:
            is_terminal_complete = next_delivery_status in COMPLETED_DELIVERY_STATUSES
            if alloc is not None:
                alloc.delivery_status = next_delivery_status
                if notes is not None:
                    alloc.delivery_notes = notes.strip() or None
                if next_delivery_status in ("Picked Up", "In Transit"):
                    alloc.status = "In Transit"
                elif is_terminal_complete:
                    alloc.status = "Completed"
                    alloc.live_location_enabled = False
                    alloc.volunteer_lat = None
                    alloc.volunteer_lng = None
                    alloc.volunteer_location_updated_at = None
                alloc.updated_at = now

            if req is not None:
                req.delivery_status = next_delivery_status
                if notes is not None:
                    req.delivery_notes = notes.strip() or None
                if next_delivery_status in ("Picked Up", "In Transit"):
                    req.status = "In Transit"
                elif is_terminal_complete:
                    req.status = "Fulfilled"
                    req.live_location_enabled = False
                    req.volunteer_lat = None
                    req.volunteer_lng = None
                    req.volunteer_location_updated_at = None
                req.updated_at = now

            donation = alloc.donation if alloc else req.donation  # type: ignore[union-attr]
            receiver_id = alloc.receiver_id if alloc else req.receiver_id  # type: ignore[union-attr]
            title = donation.title if donation else "Community Resource"

            if is_terminal_complete and donation and donation.remaining_quantity == 0:
                donation.status = "Picked Up"

            # Emit deduplicated lifecycle notifications on key volunteer milestones
            if prev_status != next_delivery_status:
                if next_delivery_status == "Accepted":
                    if donation:
                        create_notification(
                            db,
                            user_id=donation.donor_id,
                            event_type="DELIVERY_ACCEPTED",
                            title="Volunteer Accepted Pickup",
                            message=f"A volunteer accepted the pickup task for '{title}'.",
                            related_entity_id=delivery_id,
                            dedupe_key=f"deliv_accept:{delivery_id}:{donation.donor_id}",
                        )
                    create_notification(
                        db,
                        user_id=receiver_id,
                        event_type="DELIVERY_ACCEPTED",
                        title="Volunteer Accepted Delivery",
                        message=f"A volunteer accepted delivery of '{title}' to your location.",
                        related_entity_id=delivery_id,
                        dedupe_key=f"deliv_accept:{delivery_id}:{receiver_id}",
                    )
                elif next_delivery_status == "Picked Up":
                    if donation:
                        create_notification(
                            db,
                            user_id=donation.donor_id,
                            event_type="DELIVERY_PICKED_UP",
                            title="Donation Picked Up",
                            message=f"Volunteer picked up '{title}' from your pickup point.",
                            related_entity_id=delivery_id,
                            dedupe_key=f"deliv_pickup:{delivery_id}:{donation.donor_id}",
                        )
                    create_notification(
                        db,
                        user_id=receiver_id,
                        event_type="DELIVERY_PICKED_UP",
                        title="Resource Picked Up",
                        message=f"Volunteer has picked up '{title}' and is preparing transit.",
                        related_entity_id=delivery_id,
                        dedupe_key=f"deliv_pickup:{delivery_id}:{receiver_id}",
                    )
                elif next_delivery_status == "In Transit":
                    create_notification(
                        db,
                        user_id=receiver_id,
                        event_type="DELIVERY_IN_TRANSIT",
                        title="Delivery In Transit",
                        message=f"Your resource '{title}' is now in transit.",
                        related_entity_id=delivery_id,
                        dedupe_key=f"deliv_transit:{delivery_id}:{receiver_id}",
                    )
                elif is_terminal_complete:
                    if donation:
                        create_notification(
                            db,
                            user_id=donation.donor_id,
                            event_type="DELIVERY_COMPLETED",
                            title="Delivery Completed",
                            message=f"'{title}' has been successfully delivered to the receiver.",
                            related_entity_id=delivery_id,
                            dedupe_key=f"deliv_done:{delivery_id}:{donation.donor_id}",
                        )
                    create_notification(
                        db,
                        user_id=receiver_id,
                        event_type="DELIVERY_COMPLETED",
                        title="Delivery Completed",
                        message=f"'{title}' has been marked delivered.",
                        related_entity_id=delivery_id,
                        dedupe_key=f"deliv_done:{delivery_id}:{receiver_id}",
                    )

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Delivery status update failed and was rolled back.",
        ) from exc

    all_deliveries = list_all_deliveries(db)
    updated = next(
        (d for d in all_deliveries if d["id"] == delivery_id or d["sourceId"] == (alloc.id if alloc else req.id)),  # type: ignore[union-attr]
        None,
    )
    if updated is None:
        raise HTTPException(status_code=500, detail="Failed to reload delivery.")
    return updated, prev_status


def list_volunteers_with_stats(
    db: Session,
    *,
    search: str | None = None,
    available: bool | None = None,
) -> list[dict]:
    """Return all volunteers with availability and task performance metrics."""
    volunteers = (
        db.query(User)
        .filter(User.role == "volunteer")
        .order_by(User.created_at.desc())
        .all()
    )
    deliveries = list_all_deliveries(db)

    by_volunteer: dict[str, list[dict]] = {}
    for d in deliveries:
        vid = d.get("assignedVolunteerId")
        if vid:
            by_volunteer.setdefault(vid, []).append(d)

    result: list[dict] = []
    q = (search or "").strip().lower()
    for vol in volunteers:
        if q and not (
            q in vol.name.lower()
            or q in vol.email.lower()
            or (vol.phone and q in vol.phone.lower())
        ):
            continue
        if available is not None and vol.volunteer_available != available:
            continue

        tasks = by_volunteer.get(vol.id, [])
        active_tasks = sum(1 for t in tasks if t["deliveryStatus"] in ACTIVE_DELIVERY_STATUSES)
        completed = sum(1 for t in tasks if t["deliveryStatus"] in COMPLETED_DELIVERY_STATUSES)
        failed = sum(1 for t in tasks if t["deliveryStatus"] == "Failed")
        cancelled = sum(1 for t in tasks if t["deliveryStatus"] == "Cancelled")
        finished = completed + failed + cancelled
        completion_rate = round((completed / finished) * 100.0, 1) if finished > 0 else 100.0

        result.append(
            {
                "id": vol.id,
                "name": vol.name,
                "email": vol.email,
                "phone": vol.phone,
                "organization": vol.organization,
                "address": vol.address,
                "isActive": vol.is_active,
                "accountStatus": vol.account_status,
                "volunteerAvailable": vol.volunteer_available,
                "maxTravelKm": vol.max_travel_km,
                "activeTasksCount": active_tasks,
                "completedDeliveriesCount": completed,
                "failedTasksCount": failed,
                "cancelledTasksCount": cancelled,
                "totalAssignedCount": len(tasks),
                "completionRate": completion_rate,
                "createdAt": vol.created_at.isoformat(),
            }
        )
    return result


def find_matching_volunteers(
    db: Session,
    *,
    pickup_lat: float,
    pickup_lng: float,
    dropoff_lat: float | None = None,
    dropoff_lng: float | None = None,
    max_distance_km: float | None = None,
    max_workload: int = 5,
    include_busy: bool = False,
) -> list[dict]:
    """Find and rank volunteers by Haversine distance, availability, workload, and max travel distance."""
    volunteers = (
        db.query(User)
        .filter(
            User.role == "volunteer",
            User.is_active.is_(True),
            User.account_status == "active",
        )
        .all()
    )
    deliveries = list_all_deliveries(db)
    active_by_vol: dict[str, int] = {}
    for d in deliveries:
        vid = d.get("assignedVolunteerId")
        if vid and d["deliveryStatus"] in ACTIVE_DELIVERY_STATUSES:
            active_by_vol[vid] = active_by_vol.get(vid, 0) + 1

    delivery_leg_km = (
        haversine_distance_km(pickup_lat, pickup_lng, dropoff_lat, dropoff_lng)
        if dropoff_lat is not None and dropoff_lng is not None
        else 0.0
    )

    candidates: list[dict] = []
    for vol in volunteers:
        if not include_busy and not vol.volunteer_available:
            continue
        active_tasks = active_by_vol.get(vol.id, 0)
        if active_tasks > max_workload:
            continue

        dist_to_pickup = haversine_distance_km(
            vol.lat, vol.lng, pickup_lat, pickup_lng
        )
        effective_limit = (
            min(float(vol.max_travel_km), float(max_distance_km))
            if max_distance_km is not None
            else float(vol.max_travel_km)
        )
        if dist_to_pickup > effective_limit:
            continue

        total_route_km = round(dist_to_pickup + delivery_leg_km, 1)
        proximity_score = max(0.0, 1.0 - (dist_to_pickup / max(effective_limit, 1.0)))
        workload_score = max(0.0, 1.0 - (active_tasks / max(max_workload + 1, 1)))
        suitability_score = round((0.65 * proximity_score + 0.35 * workload_score) * 100.0, 1)

        candidates.append(
            {
                "id": vol.id,
                "name": vol.name,
                "organization": vol.organization,
                "approximateLocation": mask_location_for_privacy(vol.address),
                "volunteerAvailable": vol.volunteer_available,
                "maxTravelKm": vol.max_travel_km,
                "activeTasksCount": active_tasks,
                "distanceToPickupKm": dist_to_pickup,
                "deliveryDistanceKm": delivery_leg_km,
                "totalRouteKm": total_route_km,
                "estimatedMinutes": estimate_travel_minutes(total_route_km),
                "suitabilityScore": suitability_score,
            }
        )

    candidates.sort(key=lambda c: (-c["suitabilityScore"], c["distanceToPickupKm"], c["activeTasksCount"]))
    return candidates


def serialize_delivery_for_actor(
    record: dict,
    *,
    actor: User,
) -> dict:
    """Enforce location privacy so exact addresses and live volunteer coords are shared only with authorized participants."""
    out = dict(record)
    is_admin = actor.role == "admin"
    is_donor_owner = actor.id == record.get("donorId")
    is_receiver_owner = actor.id == record.get("receiverId")
    is_assigned_volunteer = actor.id == record.get("assignedVolunteerId")
    is_authorized_participant = (
        is_admin or is_donor_owner or is_receiver_owner or is_assigned_volunteer
    )

    if not is_authorized_participant:
        # Unassigned volunteer browsing open tasks sees masked neighborhood & rounded pins
        p_lat, p_lng = mask_coordinates_for_privacy(
            record["pickupCoordinates"]["lat"],
            record["pickupCoordinates"]["lng"],
        )
        d_lat, d_lng = mask_coordinates_for_privacy(
            record["deliveryCoordinates"]["lat"],
            record["deliveryCoordinates"]["lng"],
        )
        out["pickupLocation"] = record.get("approximatePickupLocation") or "Local Neighborhood"
        out["deliveryLocation"] = record.get("approximateDeliveryLocation") or "Local Neighborhood"
        out["pickupCoordinates"] = {"lat": p_lat, "lng": p_lng}
        out["deliveryCoordinates"] = {"lat": d_lat, "lng": d_lng}
        out["navigationUrl"] = None
        out["volunteerCoordinates"] = None
        out["volunteerLocationUpdatedAt"] = None
        out["liveLocationEnabled"] = False

    return out


def update_delivery_live_location(
    db: Session,
    *,
    delivery_id: str,
    volunteer: User,
    live_location_enabled: bool,
    lat: float | None = None,
    lng: float | None = None,
) -> dict:
    """Update live volunteer coordinates for an active delivery with explicit user permission."""
    alloc, req = _resolve_delivery_targets(db, delivery_id)
    assigned_id = (
        (alloc.assigned_volunteer_id if alloc else None)
        or (req.assigned_volunteer_id if req else None)
    )
    if assigned_id != volunteer.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the volunteer assigned to this delivery can share live location.",
        )

    current_status = derive_delivery_status(
        explicit_delivery_status=(
            (alloc.delivery_status if alloc else None)
            or (req.delivery_status if req else None)
        ),
        parent_status=(alloc.status if alloc else req.status),  # type: ignore[union-attr]
        assigned_volunteer_id=assigned_id,
    )
    if current_status not in ACTIVE_DELIVERY_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot update live location when delivery status is {current_status}.",
        )

    if live_location_enabled and (lat is None or lng is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Valid coordinates are required when live location sharing is enabled.",
        )

    now = datetime.now(timezone.utc)
    if live_location_enabled and lat is not None and lng is not None:
        volunteer.lat = lat
        volunteer.lng = lng
        volunteer.location_updated_at = now
        if alloc is not None:
            alloc.live_location_enabled = True
            alloc.volunteer_lat = lat
            alloc.volunteer_lng = lng
            alloc.volunteer_location_updated_at = now
            alloc.updated_at = now
        if req is not None:
            req.live_location_enabled = True
            req.volunteer_lat = lat
            req.volunteer_lng = lng
            req.volunteer_location_updated_at = now
            req.updated_at = now
    else:
        if alloc is not None:
            alloc.live_location_enabled = False
            alloc.volunteer_lat = None
            alloc.volunteer_lng = None
            alloc.volunteer_location_updated_at = None
            alloc.updated_at = now
        if req is not None:
            req.live_location_enabled = False
            req.volunteer_lat = None
            req.volunteer_lng = None
            req.volunteer_location_updated_at = None
            req.updated_at = now

    db.commit()
    all_deliveries = list_all_deliveries(db)
    updated = next(
        (d for d in all_deliveries if d["id"] == delivery_id or d["sourceId"] == (alloc.id if alloc else req.id)),  # type: ignore[union-attr]
        None,
    )
    if updated is None:
        raise HTTPException(status_code=500, detail="Failed to reload delivery.")
    return serialize_delivery_for_actor(updated, actor=volunteer)
