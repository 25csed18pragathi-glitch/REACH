"""Location-Based Matching and Delivery Tracking API routes."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.security import get_current_user, require_roles
from app.db.session import get_db
from app.models.donation import Donation
from app.models.user import User
from app.schemas.auth import UserOut
from app.schemas.location import (
    DeliveryAssignRequest,
    DeliveryStatusTransitionRequest,
    LiveLocationUpdateRequest,
    UserLocationUpdate,
)
from app.services.geo import haversine_distance_km
from app.services.serializers import serialize_user
from app.services.volunteer_service import (
    ACTIVE_DELIVERY_STATUSES,
    assign_volunteer_to_delivery,
    find_matching_volunteers,
    list_all_deliveries,
    serialize_delivery_for_actor,
    update_delivery_live_location,
    update_delivery_status,
)

router = APIRouter(prefix="/location", tags=["location-tracking"])


@router.put("/me", response_model=UserOut)
def update_my_location(
    payload: UserLocationUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    """Update the authenticated user's real coordinates, address, and volunteer travel settings."""
    if payload.address is not None:
        cleaned = payload.address.strip()
        if cleaned:
            current_user.address = cleaned

    current_user.lat = payload.coordinates.lat
    current_user.lng = payload.coordinates.lng
    current_user.location_updated_at = datetime.now(timezone.utc)

    if current_user.role == "volunteer":
        if payload.volunteerAvailable is not None:
            current_user.volunteer_available = payload.volunteerAvailable
        if payload.maxTravelKm is not None:
            current_user.max_travel_km = payload.maxTravelKm

    db.commit()
    db.refresh(current_user)
    return serialize_user(current_user)


@router.get("/volunteers/match")
def match_volunteers_for_location(
    pickup_lat: float = Query(..., ge=-90, le=90),
    pickup_lng: float = Query(..., ge=-180, le=180),
    dropoff_lat: float | None = Query(default=None, ge=-90, le=90),
    dropoff_lng: float | None = Query(default=None, ge=-180, le=180),
    max_distance_km: float | None = Query(default=None, ge=1, le=100),
    max_workload: int = Query(default=5, ge=0, le=50),
    include_busy: bool = Query(default=False),
    _: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Find available volunteers ranked by Haversine distance, workload, and max travel limit."""
    return find_matching_volunteers(
        db,
        pickup_lat=pickup_lat,
        pickup_lng=pickup_lng,
        dropoff_lat=dropoff_lat,
        dropoff_lng=dropoff_lng,
        max_distance_km=max_distance_km,
        max_workload=max_workload,
        include_busy=include_busy,
    )


@router.get("/donations/{donation_id}/volunteers")
def match_volunteers_for_donation(
    donation_id: str,
    receiver_id: str | None = Query(default=None),
    max_distance_km: float | None = Query(default=None, ge=1, le=100),
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Find suitable volunteers for a specific donation pickup (and optional receiver drop-off)."""
    donation = (
        db.query(Donation)
        .options(joinedload(Donation.donor))
        .filter(Donation.id == donation_id)
        .first()
    )
    if not donation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation not found.",
        )
    if current_user.role != "admin" and donation.donor_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view volunteer matches for your own donations.",
        )

    dropoff_lat = None
    dropoff_lng = None
    if receiver_id:
        receiver = (
            db.query(User)
            .filter(User.id == receiver_id, User.role == "receiver")
            .first()
        )
        if not receiver:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Receiver not found.",
            )
        dropoff_lat = receiver.lat
        dropoff_lng = receiver.lng

    volunteers = find_matching_volunteers(
        db,
        pickup_lat=donation.lat,
        pickup_lng=donation.lng,
        dropoff_lat=dropoff_lat,
        dropoff_lng=dropoff_lng,
        max_distance_km=max_distance_km,
    )
    return {
        "donationId": donation.id,
        "donationTitle": donation.title,
        "pickupCoordinates": {"lat": donation.lat, "lng": donation.lng},
        "matchedVolunteers": volunteers,
    }


@router.get("/deliveries")
def list_role_scoped_deliveries(
    delivery_status: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """List deliveries scoped strictly by caller role with location-privacy enforcement."""
    deliveries = list_all_deliveries(db, delivery_status=delivery_status)

    if current_user.role == "admin":
        scoped = deliveries
    elif current_user.role == "donor":
        scoped = [d for d in deliveries if d.get("donorId") == current_user.id]
    elif current_user.role == "receiver":
        scoped = [d for d in deliveries if d.get("receiverId") == current_user.id]
    elif current_user.role == "volunteer":
        # Volunteers see tasks assigned to them, or unassigned active tasks within their max_travel_km
        scoped = []
        for d in deliveries:
            if d.get("assignedVolunteerId") == current_user.id:
                scoped.append(d)
            elif (
                d.get("assignedVolunteerId") is None
                and d.get("deliveryStatus") in ACTIVE_DELIVERY_STATUSES
            ):
                dist_to_pickup = haversine_distance_km(
                    current_user.lat,
                    current_user.lng,
                    d["pickupCoordinates"]["lat"],
                    d["pickupCoordinates"]["lng"],
                )
                if dist_to_pickup <= float(current_user.max_travel_km):
                    d_copy = dict(d)
                    d_copy["distanceToPickupKm"] = dist_to_pickup
                    scoped.append(d_copy)
    else:
        scoped = []

    result = []
    for d in scoped:
        if "distanceToPickupKm" not in d and current_user.role == "volunteer":
            d = dict(d)
            d["distanceToPickupKm"] = haversine_distance_km(
                current_user.lat,
                current_user.lng,
                d["pickupCoordinates"]["lat"],
                d["pickupCoordinates"]["lng"],
            )
        result.append(serialize_delivery_for_actor(d, actor=current_user))
    return result


@router.get("/deliveries/{delivery_id}")
def get_delivery_tracking_detail(
    delivery_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return full route and live tracking detail for an authorized delivery participant."""
    deliveries = list_all_deliveries(db)
    target = next(
        (d for d in deliveries if d["id"] == delivery_id or d["sourceId"] == delivery_id),
        None,
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Delivery record not found.",
        )

    is_authorized = (
        current_user.role == "admin"
        or target.get("donorId") == current_user.id
        or target.get("receiverId") == current_user.id
        or target.get("assignedVolunteerId") == current_user.id
    )
    if not is_authorized:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to inspect exact tracking details for this delivery.",
        )

    return serialize_delivery_for_actor(target, actor=current_user)


@router.post("/deliveries/{delivery_id}/assign")
def assign_or_claim_delivery(
    delivery_id: str,
    payload: DeliveryAssignRequest,
    current_user: User = Depends(require_roles("volunteer", "donor", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Assign a volunteer (donor/admin) or self-assign/accept an open delivery (volunteer)."""
    deliveries = list_all_deliveries(db)
    target = next(
        (d for d in deliveries if d["id"] == delivery_id or d["sourceId"] == delivery_id),
        None,
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Delivery record not found.",
        )

    if current_user.role == "donor" and target.get("donorId") != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Donors can only assign volunteers to their own donations.",
        )

    if current_user.role == "volunteer":
        if target.get("assignedVolunteerId") and target.get("assignedVolunteerId") != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This delivery is already assigned to another volunteer.",
            )
        target_volunteer_id = current_user.id
    else:
        if not payload.volunteerId:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="volunteerId is required.",
            )
        target_volunteer_id = payload.volunteerId

    updated, _ = assign_volunteer_to_delivery(
        db,
        delivery_id=target["id"],
        volunteer_id=target_volunteer_id,
        notes=payload.notes,
    )
    return serialize_delivery_for_actor(updated, actor=current_user)


@router.patch("/deliveries/{delivery_id}/status")
def transition_delivery_status(
    delivery_id: str,
    payload: DeliveryStatusTransitionRequest,
    current_user: User = Depends(require_roles("volunteer", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Advance delivery status (Accepted, Picked Up, In Transit, Delivered) with authorization checks."""
    deliveries = list_all_deliveries(db)
    target = next(
        (d for d in deliveries if d["id"] == delivery_id or d["sourceId"] == delivery_id),
        None,
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Delivery record not found.",
        )

    if current_user.role == "volunteer":
        assigned_id = target.get("assignedVolunteerId")
        if assigned_id and assigned_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only update deliveries assigned to you.",
            )
        if not assigned_id:
            if payload.deliveryStatus != "Accepted":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Accept the delivery assignment before updating pickup or transit status.",
                )
            assign_volunteer_to_delivery(
                db,
                delivery_id=target["id"],
                volunteer_id=current_user.id,
                notes=payload.notes,
            )

        allowed_volunteer_statuses = {
            "Accepted",
            "Pickup In Progress",
            "Picked Up",
            "In Transit",
            "Delivered",
            "Completed",
        }
        if payload.deliveryStatus not in allowed_volunteer_statuses:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Volunteers cannot set this delivery status.",
            )

    updated, _ = update_delivery_status(
        db,
        delivery_id=target["id"],
        next_delivery_status=payload.deliveryStatus,
        notes=payload.notes,
    )
    return serialize_delivery_for_actor(updated, actor=current_user)


@router.patch("/deliveries/{delivery_id}/live-location")
def update_live_location(
    delivery_id: str,
    payload: LiveLocationUpdateRequest,
    current_user: User = Depends(require_roles("volunteer")),
    db: Session = Depends(get_db),
) -> dict:
    """Allow the assigned volunteer to share or stop sharing live GPS coordinates for an active delivery."""
    return update_delivery_live_location(
        db,
        delivery_id=delivery_id,
        volunteer=current_user,
        live_location_enabled=payload.liveLocationEnabled,
        lat=payload.coordinates.lat if payload.coordinates else None,
        lng=payload.coordinates.lng if payload.coordinates else None,
    )
