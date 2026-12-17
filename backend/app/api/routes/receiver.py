"""Receiver profile, search preferences, and resource requirements routes."""

import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import require_roles
from app.db.session import get_db
from app.models.matching import ReceiverRequirement
from app.models.user import ReceiverPreference, User
from app.schemas.matching import (
    ReceiverRequirementCreate,
    ReceiverRequirementOut,
)
from app.schemas.receiver import ReceiverProfileSchema
from app.services.serializers import (
    serialize_receiver_profile,
    serialize_requirement,
)

router = APIRouter(prefix="/receiver", tags=["receiver"])


def _get_or_create_preference(user: User, db: Session) -> ReceiverPreference:
    pref = (
        db.query(ReceiverPreference)
        .filter(ReceiverPreference.user_id == user.id)
        .first()
    )
    if pref is None:
        pref = ReceiverPreference(user_id=user.id)
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return pref


@router.get("/profile", response_model=ReceiverProfileSchema)
def get_receiver_profile(
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> ReceiverProfileSchema:
    """Return the authenticated receiver's profile and discovery preferences."""
    pref = _get_or_create_preference(current_user, db)
    return serialize_receiver_profile(current_user, pref)


@router.put("/profile", response_model=ReceiverProfileSchema)
def update_receiver_profile(
    payload: ReceiverProfileSchema,
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> ReceiverProfileSchema:
    """Update receiver contact info, categories, urgency, readiness, and 1-50 km radius."""
    if not payload.requiredCategories:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Select at least one required category.",
        )

    current_user.name = payload.name.strip()
    current_user.organization = payload.organization.strip()
    current_user.phone = payload.phone.strip()
    current_user.address = payload.address.strip()
    current_user.lat = payload.coordinates.lat
    current_user.lng = payload.coordinates.lng

    pref = _get_or_create_preference(current_user, db)
    pref.required_categories = json.dumps(payload.requiredCategories)
    pref.preferred_radius_km = payload.preferredRadiusKm
    pref.urgency_level = payload.urgencyLevel
    pref.beneficiaries_count = payload.beneficiariesCount
    pref.collection_ready = payload.collectionReady

    db.commit()
    db.refresh(current_user)
    db.refresh(pref)
    return serialize_receiver_profile(current_user, pref)


@router.get("/requirements", response_model=list[ReceiverRequirementOut])
def list_my_requirements(
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> list[ReceiverRequirementOut]:
    """List resource requirements for the authenticated receiver (or all for admin)."""
    query = db.query(ReceiverRequirement).order_by(
        ReceiverRequirement.created_at.desc()
    )
    if current_user.role != "admin":
        query = query.filter(ReceiverRequirement.receiver_id == current_user.id)
    return [serialize_requirement(r) for r in query.all()]


@router.post(
    "/requirements",
    response_model=ReceiverRequirementOut,
    status_code=status.HTTP_201_CREATED,
)
def create_requirement(
    payload: ReceiverRequirementCreate,
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> ReceiverRequirementOut:
    """Create a receiver resource requirement used by the RM matching engine."""
    req = ReceiverRequirement(
        receiver_id=current_user.id,
        category=payload.category,
        required_quantity=payload.requiredQuantity,
        fulfilled_quantity=0.0,
        urgency=payload.urgency,
        beneficiaries_count=payload.beneficiariesCount,
        collection_ready=payload.collectionReady,
        notes=payload.notes.strip() if payload.notes else None,
        status="Open",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return serialize_requirement(req)


@router.delete("/requirements/{requirement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_requirement(
    requirement_id: str,
    current_user: User = Depends(require_roles("receiver", "admin")),
    db: Session = Depends(get_db),
) -> None:
    """Delete a receiver requirement."""
    req = (
        db.query(ReceiverRequirement)
        .filter(ReceiverRequirement.id == requirement_id)
        .first()
    )
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receiver requirement not found.",
        )
    if current_user.role != "admin" and req.receiver_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own requirements.",
        )
    db.delete(req)
    db.commit()
