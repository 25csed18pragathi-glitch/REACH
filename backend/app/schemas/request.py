"""Donation request and allocation schemas."""

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.donation import DonationCategory

RequestStatus = Literal[
    "Pending", "Approved", "In Transit", "Fulfilled", "Rejected"
]


class RequestCreate(BaseModel):
    donationId: str = Field(..., min_length=1)
    requestedQuantity: float = Field(..., gt=0)
    notes: str | None = Field(default=None, max_length=500)


class RequestStatusUpdate(BaseModel):
    status: RequestStatus


class DonationRequestOut(BaseModel):
    id: str
    donationId: str
    donationTitle: str
    donationCategory: DonationCategory
    donorName: str
    receiverId: str
    receiverName: str
    requestedQuantity: float
    allocatedQuantity: float | None = None
    unit: str
    pickupLocation: str
    notes: str | None = None
    status: RequestStatus
    createdAt: str
    updatedAt: str
