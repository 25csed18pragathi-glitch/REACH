"""Receiver profile schemas."""

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.auth import GeoCoordinatesSchema
from app.schemas.donation import DonationCategory

UrgencyLevel = Literal["Low", "Medium", "High", "Critical"]


class ReceiverProfileSchema(BaseModel):
    userId: str | None = None
    name: str = Field(..., min_length=2, max_length=120)
    organization: str = Field(..., min_length=2, max_length=150)
    phone: str = Field(default="", max_length=40)
    address: str = Field(default="", max_length=255)
    coordinates: GeoCoordinatesSchema
    requiredCategories: list[DonationCategory] = Field(
        default_factory=lambda: ["Food", "Clothes", "Essentials"]
    )
    preferredRadiusKm: int = Field(default=12, ge=1, le=50)
    urgencyLevel: UrgencyLevel = "Medium"
    beneficiariesCount: int = Field(default=25, ge=1, le=50000)
    collectionReady: bool = True
