"""Pydantic schemas for Resource Matching (RM) and Notifications."""

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.auth import GeoCoordinatesSchema
from app.schemas.donation import DonationCategory, FoodSafetyDetailsSchema

UrgencyLevel = Literal["Low", "Medium", "High", "Critical"]
RequirementStatus = Literal["Open", "Partially Fulfilled", "Fulfilled"]
AllocationStatus = Literal["Allocated", "In Transit", "Completed", "Cancelled"]


class ReceiverRequirementCreate(BaseModel):
    category: DonationCategory
    requiredQuantity: float = Field(..., gt=0)
    urgency: UrgencyLevel = "Medium"
    beneficiariesCount: int = Field(default=25, ge=1, le=50000)
    collectionReady: bool = True
    notes: str | None = Field(default=None, max_length=500)


class ReceiverRequirementOut(BaseModel):
    id: str
    receiverId: str
    category: DonationCategory
    requiredQuantity: float
    fulfilledQuantity: float
    remainingRequired: float
    urgency: UrgencyLevel
    beneficiariesCount: int
    collectionReady: bool
    notes: str | None = None
    status: RequirementStatus
    createdAt: str


class ScoreBreakdownSchema(BaseModel):
    urgency: float
    beneficiaries: float
    shortageAndCoverage: float
    expiryPriority: float
    distanceAndReadiness: float
    waitFairness: float


class MatchRecommendationOut(BaseModel):
    donationId: str
    donorName: str
    title: str
    category: DonationCategory
    availableQuantity: float
    totalQuantity: float
    requiredQuantity: float
    unit: str
    condition: str
    approximateLocation: str
    coordinates: GeoCoordinatesSchema
    distanceKm: float
    pickupDeadline: str
    expiryTime: str
    foodSafety: FoodSafetyDetailsSchema | None = None
    matchScore: float
    scoreBreakdown: ScoreBreakdownSchema
    reasons: list[str]
    alreadyRequested: bool = False
    requirementId: str | None = None


class MatchingDiagnosticsSchema(BaseModel):
    totalActiveDonations: int = 0
    expiredFiltered: int = 0
    categoryMismatchFiltered: int = 0
    outsideRadiusFiltered: int = 0
    zeroQuantityFiltered: int = 0


class RecommendationsResponse(BaseModel):
    recommendations: list[MatchRecommendationOut]
    preferredRadiusKm: int
    hasRequirements: bool
    diagnostics: MatchingDiagnosticsSchema


class MatchedReceiverOut(BaseModel):
    receiverId: str
    receiverName: str
    organization: str
    approximateLocation: str
    coordinates: GeoCoordinatesSchema
    distanceKm: float
    requiredQuantity: float
    urgency: UrgencyLevel
    beneficiariesCount: int
    collectionReady: bool
    matchScore: float
    scoreBreakdown: ScoreBreakdownSchema
    reasons: list[str]
    requirementId: str | None = None
    existingRequestId: str | None = None
    existingRequestStatus: str | None = None
    requestedQuantity: float | None = None
    allocatedQuantity: float | None = None


class DonationReceiversResponse(BaseModel):
    donationId: str
    donationTitle: str
    category: DonationCategory
    remainingQuantity: float
    unit: str
    matchedReceivers: list[MatchedReceiverOut]


class AllocationCreate(BaseModel):
    donationId: str = Field(..., min_length=1)
    receiverId: str = Field(..., min_length=1)
    allocatedQuantity: float = Field(..., gt=0)
    requestId: str | None = None
    requirementId: str | None = None
    idempotencyKey: str | None = Field(default=None, max_length=128)
    notes: str | None = Field(default=None, max_length=500)


class AllocationOut(BaseModel):
    id: str
    donationId: str
    donationTitle: str
    donationCategory: DonationCategory
    donorId: str
    donorName: str
    receiverId: str
    receiverName: str
    requestId: str | None = None
    requirementId: str | None = None
    requestedQuantity: float
    allocatedQuantity: float
    unit: str
    distanceKm: float
    matchScore: float
    reasons: list[str]
    status: AllocationStatus
    pickupLocation: str
    approximateLocation: str
    notes: str | None = None
    createdAt: str
    updatedAt: str


class CategoryStatSchema(BaseModel):
    category: DonationCategory
    availableUnits: float
    allocatedUnits: float
    unfulfilledUnits: float


class MatchingSummaryOut(BaseModel):
    availableDonationsCount: int
    totalAvailableUnits: float
    totalMatchingRequests: int
    successfulAllocations: int
    pendingRequests: int
    unfulfilledRequirementsCount: int
    unfulfilledRequiredUnits: float
    totalBeneficiariesReached: int
    categoryBreakdown: list[CategoryStatSchema]


class NotificationOut(BaseModel):
    id: str
    eventType: str
    title: str
    message: str
    relatedEntityId: str | None = None
    isRead: bool
    createdAt: str
