"""Receiver profile and search-preference routes."""

import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import require_roles
from app.db.session import get_db
from app.models.user import ReceiverPreference, User
from app.schemas.receiver import ReceiverProfileSchema
from app.services.serializers import serialize_receiver_profile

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
    """Update receiver contact info, categories, coordinates, and 1-50 km radius."""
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

    db.commit()
    db.refresh(current_user)
    db.refresh(pref)
    return serialize_receiver_profile(current_user, pref)
