"""Donation CRUD, status updates, nearby discovery, and donor request listing."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.security import require_roles
from app.db.session import get_db
from app.models.donation import Donation, FoodSafetyDetail
from app.models.matching import ResourceAllocation
from app.models.request import DonationRequest
from app.models.user import User
from app.schemas.donation import (
    DonationCreate,
    DonationOut,
    DonationStatusUpdate,
    DonationUpdate,
)
from app.schemas.request import DonationRequestOut
from app.services.geo import haversine_distance_km
from app.services.notification_service import create_notification
from app.services.serializers import (
    parse_optional_iso,
    serialize_donation,
    serialize_request,
)

router = APIRouter(prefix="/donations", tags=["donations"])


def _get_owned_donation(
    donation_id: str, current_user: User, db: Session
) -> Donation:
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
    if current_user.role != "admin" and donation.donor_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to modify this donation.",
        )
    return donation


@router.get("/my", response_model=list[DonationOut])
def get_my_donations(
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> list[DonationOut]:
    """List donations posted by the current donor (or all donations for admin)."""
    query = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .order_by(Donation.created_at.desc())
    )
    if current_user.role != "admin":
        query = query.filter(Donation.donor_id == current_user.id)
    return [serialize_donation(d) for d in query.all()]


@router.get("/nearby", response_model=list[DonationOut])
def get_nearby_donations(
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(default=12.0, ge=1, le=50),
    categories: str = Query(default=""),
    current_user: User = Depends(require_roles("receiver", "volunteer", "admin")),
    db: Session = Depends(get_db),
) -> list[DonationOut]:
    """Find available donations within the requested radius and categories (privacy-masked pre-allocation)."""
    allowed_categories = {
        c.strip() for c in categories.split(",") if c.strip()
    }

    approved_donation_ids: set[str] = set()
    if current_user.role == "receiver":
        approved_donation_ids = {
            r.donation_id
            for r in db.query(DonationRequest)
            .filter(
                DonationRequest.receiver_id == current_user.id,
                DonationRequest.status.in_(["Approved", "In Transit", "Fulfilled"]),
            )
            .all()
        } | {
            a.donation_id
            for a in db.query(ResourceAllocation)
            .filter(
                ResourceAllocation.receiver_id == current_user.id,
                ResourceAllocation.status != "Cancelled",
            )
            .all()
        }

    query = (
        db.query(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.food_safety))
        .filter(Donation.status == "Available", Donation.remaining_quantity > 0)
    )
    if allowed_categories:
        query = query.filter(Donation.category.in_(allowed_categories))

    matched: list[tuple[float, DonationOut]] = []
    for donation in query.all():
        distance = haversine_distance_km(lat, lng, donation.lat, donation.lng)
        if distance <= radius_km:
            should_mask = (
                current_user.role == "receiver"
                and donation.id not in approved_donation_ids
            ) or current_user.role == "volunteer"
            matched.append(
                (distance, serialize_donation(donation, distance, mask_location=should_mask))
            )

    matched.sort(key=lambda item: item[0])
    return [item[1] for item in matched]


@router.get("/requests", response_model=list[DonationRequestOut])
def get_donation_requests(
    current_user: User = Depends(require_roles("donor", "volunteer", "admin")),
    db: Session = Depends(get_db),
) -> list[DonationRequestOut]:
    """List incoming requests for a donor's donations, volunteer dispatches, or all for admin."""
    query = (
        db.query(DonationRequest)
        .join(DonationRequest.donation)
        .options(
            joinedload(DonationRequest.donation).joinedload(Donation.donor),
            joinedload(DonationRequest.receiver),
        )
        .order_by(DonationRequest.created_at.desc())
    )

    if current_user.role == "donor":
        query = query.filter(Donation.donor_id == current_user.id)
    elif current_user.role == "volunteer":
        query = query.filter(
            DonationRequest.status.in_(["Approved", "In Transit", "Fulfilled"])
        )

    return [serialize_request(r) for r in query.all()]


@router.post(
    "",
    response_model=DonationOut,
    status_code=status.HTTP_201_CREATED,
)
def create_donation(
    payload: DonationCreate,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> DonationOut:
    """Create a new surplus donation listing."""
    donation = Donation(
        donor_id=current_user.id,
        title=payload.title.strip(),
        category=payload.category,
        quantity=payload.quantity,
        remaining_quantity=payload.quantity,
        unit=payload.unit.strip(),
        description=payload.description.strip(),
        image_url=payload.imageUrl,
        condition=payload.condition.strip(),
        location=payload.location.strip(),
        lat=payload.coordinates.lat,
        lng=payload.coordinates.lng,
        pickup_deadline=payload.pickupDeadline,
        status="Available",
    )

    if payload.category == "Food" and payload.foodSafety is not None:
        donation.food_safety = FoodSafetyDetail(
            storage_type=payload.foodSafety.storageType,
            prepared_at=parse_optional_iso(payload.foodSafety.preparedAt),
            expires_at=parse_optional_iso(payload.foodSafety.expiresAt),
            allergens=payload.foodSafety.allergens,
            hygiene_confirmed=payload.foodSafety.hygieneConfirmed,
        )

    db.add(donation)
    db.commit()
    db.refresh(donation)
    return serialize_donation(donation)


@router.put("/{donation_id}", response_model=DonationOut)
def update_donation(
    donation_id: str,
    payload: DonationUpdate,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> DonationOut:
    """Update an existing donation listing."""
    donation = _get_owned_donation(donation_id, current_user, db)

    if payload.title is not None:
        donation.title = payload.title.strip()
    if payload.category is not None:
        donation.category = payload.category
    if payload.quantity is not None:
        delta = payload.quantity - donation.quantity
        donation.quantity = payload.quantity
        donation.remaining_quantity = max(0.0, donation.remaining_quantity + delta)
    if payload.unit is not None:
        donation.unit = payload.unit.strip()
    if payload.description is not None:
        donation.description = payload.description.strip()
    if payload.imageUrl is not None:
        donation.image_url = payload.imageUrl
    if payload.condition is not None:
        donation.condition = payload.condition.strip()
    if payload.location is not None:
        donation.location = payload.location.strip()
    if payload.coordinates is not None:
        donation.lat = payload.coordinates.lat
        donation.lng = payload.coordinates.lng
    if payload.pickupDeadline is not None:
        donation.pickup_deadline = payload.pickupDeadline

    if donation.category == "Food" and payload.foodSafety is not None:
        if not payload.foodSafety.hygieneConfirmed:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Food donations require hygieneConfirmed=true.",
            )
        if donation.food_safety is None:
            donation.food_safety = FoodSafetyDetail(
                storage_type=payload.foodSafety.storageType,
                prepared_at=parse_optional_iso(payload.foodSafety.preparedAt),
                expires_at=parse_optional_iso(payload.foodSafety.expiresAt),
                allergens=payload.foodSafety.allergens,
                hygiene_confirmed=payload.foodSafety.hygieneConfirmed,
            )
        else:
            donation.food_safety.storage_type = payload.foodSafety.storageType
            donation.food_safety.prepared_at = parse_optional_iso(
                payload.foodSafety.preparedAt
            )
            donation.food_safety.expires_at = parse_optional_iso(
                payload.foodSafety.expiresAt
            )
            donation.food_safety.allergens = payload.foodSafety.allergens
            donation.food_safety.hygiene_confirmed = (
                payload.foodSafety.hygieneConfirmed
            )
    elif donation.category != "Food" and donation.food_safety is not None:
        db.delete(donation.food_safety)

    db.commit()
    db.refresh(donation)
    return serialize_donation(donation)


@router.patch("/{donation_id}/status", response_model=DonationOut)
def update_donation_status(
    donation_id: str,
    payload: DonationStatusUpdate,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> DonationOut:
    """Update a donation's lifecycle status."""
    donation = _get_owned_donation(donation_id, current_user, db)
    prev_status = donation.status
    donation.status = payload.status
    if payload.status == "Picked Up":
        donation.remaining_quantity = 0.0

    if prev_status != payload.status:
        active_requests = (
            db.query(DonationRequest)
            .filter(
                DonationRequest.donation_id == donation.id,
                DonationRequest.status.in_(["Pending", "Approved", "In Transit"]),
            )
            .all()
        )
        for req in active_requests:
            create_notification(
                db,
                user_id=req.receiver_id,
                event_type="PICKUP_AVAILABILITY_CHANGED",
                title="Pickup Availability Updated",
                message=(
                    f"'{donation.title}' status changed from {prev_status} to {payload.status}."
                ),
                related_entity_id=donation.id,
                dedupe_key=f"pickup:{donation.id}:{payload.status}:{req.receiver_id}",
            )

    db.commit()
    db.refresh(donation)
    return serialize_donation(donation)


@router.delete("/{donation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_donation(
    donation_id: str,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
) -> None:
    """Delete a donation listing."""
    donation = _get_owned_donation(donation_id, current_user, db)
    db.delete(donation)
    db.commit()
