"""Donation and FoodSafety Pydantic schemas matching frontend types."""

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field, model_validator

from app.schemas.auth import GeoCoordinatesSchema

DonationCategory = Literal["Food", "Clothes", "Essentials"]
DonationStatus = Literal["Available", "Reserved", "Picked Up", "Expired"]
FoodStorageType = Literal["Ambient", "Refrigerated", "Frozen"]


class FoodSafetyDetailsSchema(BaseModel):
    storageType: FoodStorageType
    preparedAt: str | None = None
    expiresAt: str | None = None
    allergens: str | None = Field(default=None, max_length=255)
    hygieneConfirmed: bool = False


class DonationCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    category: DonationCategory
    quantity: float = Field(..., gt=0)
    unit: str = Field(..., min_length=1, max_length=40)
    description: str = Field(..., min_length=10)
    imageUrl: str | None = None
    condition: str = Field(..., min_length=2, max_length=100)
    location: str = Field(..., min_length=2, max_length=255)
    coordinates: GeoCoordinatesSchema
    pickupDeadline: datetime
    foodSafety: FoodSafetyDetailsSchema | None = None

    @model_validator(mode="after")
    def validate_food_safety(self) -> "DonationCreate":
        if self.category == "Food":
            if self.foodSafety is None or not self.foodSafety.hygieneConfirmed:
                raise ValueError(
                    "Food donations require foodSafety details with hygieneConfirmed=true."
                )
        return self


class DonationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    category: DonationCategory | None = None
    quantity: float | None = Field(default=None, gt=0)
    unit: str | None = Field(default=None, min_length=1, max_length=40)
    description: str | None = Field(default=None, min_length=10)
    imageUrl: str | None = None
    condition: str | None = Field(default=None, min_length=2, max_length=100)
    location: str | None = Field(default=None, min_length=2, max_length=255)
    coordinates: GeoCoordinatesSchema | None = None
    pickupDeadline: datetime | None = None
    foodSafety: FoodSafetyDetailsSchema | None = None


class DonationStatusUpdate(BaseModel):
    status: DonationStatus


class DonationOut(BaseModel):
    id: str
    donorId: str
    donorName: str
    title: str
    category: DonationCategory
    quantity: float
    remainingQuantity: float
    unit: str
    description: str
    imageUrl: str | None = None
    condition: str
    location: str
    coordinates: GeoCoordinatesSchema
    pickupDeadline: str
    status: DonationStatus
    foodSafety: FoodSafetyDetailsSchema | None = None
    createdAt: str
    distanceKm: float | None = None
