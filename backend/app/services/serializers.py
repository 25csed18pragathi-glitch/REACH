"""ORM-to-Pydantic serialization and datetime parsing helpers."""

from datetime import datetime, timezone
import json

from app.models.donation import Donation
from app.models.matching import Notification, ReceiverRequirement, ResourceAllocation
from app.models.request import DonationRequest
from app.models.user import ReceiverPreference, User
from app.schemas.auth import GeoCoordinatesSchema, UserOut
from app.schemas.donation import DonationOut, FoodSafetyDetailsSchema
from app.schemas.matching import (
    AllocationOut,
    NotificationOut,
    ReceiverRequirementOut,
)
from app.schemas.receiver import ReceiverProfileSchema
from app.schemas.request import DonationRequestOut
from app.services.geo import (
    mask_coordinates_for_privacy,
    mask_location_for_privacy,
)


def parse_optional_iso(value: str | None) -> datetime | None:
    """Parse an optional ISO-8601 datetime string into a UTC-aware datetime."""
    if not value:
        return None
    normalized = value.replace("Z", "+00:00")
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def serialize_user(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,  # type: ignore[arg-type]
        organization=user.organization,
        phone=user.phone,
        address=user.address,
        coordinates=GeoCoordinatesSchema(lat=user.lat, lng=user.lng),
        volunteerAvailable=user.volunteer_available,
        maxTravelKm=user.max_travel_km,
    )


def serialize_donation(
    donation: Donation,
    distance_km: float | None = None,
    mask_location: bool = False,
) -> DonationOut:
    food_safety = None
    if donation.food_safety is not None:
        fs = donation.food_safety
        food_safety = FoodSafetyDetailsSchema(
            storageType=fs.storage_type,  # type: ignore[arg-type]
            preparedAt=fs.prepared_at.isoformat() if fs.prepared_at else None,
            expiresAt=fs.expires_at.isoformat() if fs.expires_at else None,
            allergens=fs.allergens,
            hygieneConfirmed=fs.hygiene_confirmed,
        )

    donor_display = (
        donation.donor.organization or donation.donor.name
        if donation.donor
        else "Community Donor"
    )

    if mask_location:
        out_lat, out_lng = mask_coordinates_for_privacy(donation.lat, donation.lng)
        out_location = mask_location_for_privacy(donation.location)
    else:
        out_lat, out_lng = donation.lat, donation.lng
        out_location = donation.location

    return DonationOut(
        id=donation.id,
        donorId=donation.donor_id,
        donorName=donor_display,
        title=donation.title,
        category=donation.category,  # type: ignore[arg-type]
        quantity=donation.quantity,
        remainingQuantity=donation.remaining_quantity,
        unit=donation.unit,
        description=donation.description,
        imageUrl=donation.image_url,
        condition=donation.condition,
        location=out_location,
        coordinates=GeoCoordinatesSchema(lat=out_lat, lng=out_lng),
        pickupDeadline=donation.pickup_deadline.isoformat(),
        status=donation.status,  # type: ignore[arg-type]
        foodSafety=food_safety,
        createdAt=donation.created_at.isoformat(),
        distanceKm=distance_km,
    )


def serialize_request(req: DonationRequest) -> DonationRequestOut:
    donation = req.donation
    receiver = req.receiver
    donor_display = (
        donation.donor.organization or donation.donor.name
        if donation and donation.donor
        else "Community Donor"
    )
    receiver_display = (
        receiver.organization or receiver.name
        if receiver
        else "Community Receiver"
    )

    return DonationRequestOut(
        id=req.id,
        donationId=req.donation_id,
        donationTitle=donation.title if donation else "Donation",
        donationCategory=(
            donation.category if donation else "Essentials"
        ),  # type: ignore[arg-type]
        donorName=donor_display,
        receiverId=req.receiver_id,
        receiverName=receiver_display,
        requestedQuantity=req.requested_quantity,
        allocatedQuantity=req.allocated_quantity,
        unit=donation.unit if donation else "units",
        pickupLocation=donation.location if donation else "",
        notes=req.notes,
        status=req.status,  # type: ignore[arg-type]
        createdAt=req.created_at.isoformat(),
        updatedAt=req.updated_at.isoformat(),
    )


def serialize_receiver_profile(
    user: User, pref: ReceiverPreference
) -> ReceiverProfileSchema:
    try:
        categories = json.loads(pref.required_categories)
    except json.JSONDecodeError:
        categories = ["Food", "Clothes", "Essentials"]

    return ReceiverProfileSchema(
        userId=user.id,
        name=user.name,
        organization=user.organization or user.name,
        phone=user.phone or "",
        address=user.address or "",
        coordinates=GeoCoordinatesSchema(lat=user.lat, lng=user.lng),
        requiredCategories=categories,
        preferredRadiusKm=pref.preferred_radius_km,
        urgencyLevel=pref.urgency_level,  # type: ignore[arg-type]
        beneficiariesCount=pref.beneficiaries_count,
        collectionReady=pref.collection_ready,
    )


def serialize_requirement(req: ReceiverRequirement) -> ReceiverRequirementOut:
    return ReceiverRequirementOut(
        id=req.id,
        receiverId=req.receiver_id,
        category=req.category,  # type: ignore[arg-type]
        requiredQuantity=req.required_quantity,
        fulfilledQuantity=req.fulfilled_quantity,
        remainingRequired=max(0.0, req.required_quantity - req.fulfilled_quantity),
        urgency=req.urgency,  # type: ignore[arg-type]
        beneficiariesCount=req.beneficiaries_count,
        collectionReady=req.collection_ready,
        notes=req.notes,
        status=req.status,  # type: ignore[arg-type]
        createdAt=req.created_at.isoformat(),
    )


def serialize_allocation(
    alloc: ResourceAllocation, include_exact_location: bool = True
) -> AllocationOut:
    donation = alloc.donation
    receiver = alloc.receiver
    donor = donation.donor if donation else None

    try:
        reasons = json.loads(alloc.match_reasons)
    except json.JSONDecodeError:
        reasons = []

    raw_loc = donation.location if donation else ""
    approx_loc = mask_location_for_privacy(raw_loc)

    return AllocationOut(
        id=alloc.id,
        donationId=alloc.donation_id,
        donationTitle=donation.title if donation else "Donation",
        donationCategory=(
            donation.category if donation else "Essentials"
        ),  # type: ignore[arg-type]
        donorId=donation.donor_id if donation else "",
        donorName=(donor.organization or donor.name) if donor else "Community Donor",
        receiverId=alloc.receiver_id,
        receiverName=(
            (receiver.organization or receiver.name)
            if receiver
            else "Community Receiver"
        ),
        requestId=alloc.request_id,
        requirementId=alloc.requirement_id,
        requestedQuantity=alloc.requested_quantity,
        allocatedQuantity=alloc.allocated_quantity,
        unit=donation.unit if donation else "units",
        distanceKm=alloc.distance_km,
        matchScore=alloc.match_score,
        reasons=reasons,
        status=alloc.status,  # type: ignore[arg-type]
        pickupLocation=raw_loc if include_exact_location else approx_loc,
        approximateLocation=approx_loc,
        notes=alloc.notes,
        createdAt=alloc.created_at.isoformat(),
        updatedAt=alloc.updated_at.isoformat(),
    )


def serialize_notification(note: Notification) -> NotificationOut:
    return NotificationOut(
        id=note.id,
        eventType=note.event_type,
        title=note.title,
        message=note.message,
        relatedEntityId=note.related_entity_id,
        isRead=note.is_read,
        createdAt=note.created_at.isoformat(),
    )
