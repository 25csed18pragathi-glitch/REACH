"""Pydantic schemas for Location-Based Matching and Delivery Tracking."""

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.auth import GeoCoordinatesSchema

VolunteerDeliveryStatus = Literal[
    "Assigned",
    "Accepted",
    "Picked Up",
    "In Transit",
    "Delivered",
    "Completed",
    "Failed",
    "Cancelled",
]


class UserLocationUpdate(BaseModel):
    address: str | None = Field(default=None, max_length=255)
    coordinates: GeoCoordinatesSchema
    volunteerAvailable: bool | None = None
    maxTravelKm: float | None = Field(default=None, ge=1.0, le=100.0)


class LiveLocationUpdateRequest(BaseModel):
    liveLocationEnabled: bool
    coordinates: GeoCoordinatesSchema | None = None


class DeliveryStatusTransitionRequest(BaseModel):
    deliveryStatus: VolunteerDeliveryStatus
    notes: str | None = Field(default=None, max_length=500)


class DeliveryAssignRequest(BaseModel):
    volunteerId: str | None = None
    notes: str | None = Field(default=None, max_length=500)
