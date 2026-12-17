"""Pydantic request/response schemas for the Admin Management module."""

from typing import Literal
from pydantic import BaseModel, Field

AccountStatusType = Literal["active", "inactive", "suspended"]
DeliveryStatusType = Literal[
    "Assigned",
    "Accepted",
    "Pickup In Progress",
    "Picked Up",
    "In Transit",
    "Completed",
    "Failed",
    "Cancelled",
]


class UserStatusUpdateRequest(BaseModel):
    status: AccountStatusType
    reason: str | None = Field(default=None, max_length=500)


class VolunteerAvailabilityUpdateRequest(BaseModel):
    available: bool
    reason: str | None = Field(default=None, max_length=500)


class AssignVolunteerRequest(BaseModel):
    volunteerId: str = Field(..., min_length=1)
    notes: str | None = Field(default=None, max_length=500)


class DeliveryStatusUpdateRequest(BaseModel):
    deliveryStatus: DeliveryStatusType
    notes: str | None = Field(default=None, max_length=500)


class AdminDonationStatusUpdateRequest(BaseModel):
    status: Literal["Available", "Reserved", "Picked Up", "Expired"]
    reason: str | None = Field(default=None, max_length=500)
