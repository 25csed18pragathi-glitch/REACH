export type UserRole = "donor" | "receiver" | "volunteer" | "admin";

export type UrgencyLevel = "Low" | "Medium" | "High" | "Critical";

export type RequirementStatus = "Open" | "Partially Fulfilled" | "Fulfilled";

export type AllocationStatus =
  | "Allocated"
  | "In Transit"
  | "Completed"
  | "Cancelled";

export type DonationCategory = "Food" | "Clothes" | "Essentials";

export type DonationStatus =
  | "Available"
  | "Reserved"
  | "Picked Up"
  | "Expired";

export type FoodStorageType = "Ambient" | "Refrigerated" | "Frozen";

export type RequestStatus =
  | "Pending"
  | "Approved"
  | "In Transit"
  | "Fulfilled"
  | "Rejected";

export interface GeoCoordinates {
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organization?: string;
  phone?: string;
  address?: string;
  coordinates?: GeoCoordinates;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
  isMock?: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  organization?: string;
  phone?: string;
  address?: string;
}

export interface FoodSafetyDetails {
  storageType: FoodStorageType;
  preparedAt?: string;
  expiresAt?: string;
  allergens?: string;
  hygieneConfirmed: boolean;
}

export interface Donation {
  id: string;
  donorId: string;
  donorName: string;
  title: string;
  category: DonationCategory;
  quantity: number;
  remainingQuantity: number;
  unit: string;
  description: string;
  imageUrl?: string;
  condition: string;
  location: string;
  coordinates: GeoCoordinates;
  pickupDeadline: string;
  status: DonationStatus;
  foodSafety?: FoodSafetyDetails;
  createdAt: string;
  distanceKm?: number;
}

export interface CreateDonationPayload {
  title: string;
  category: DonationCategory;
  quantity: number;
  unit: string;
  description: string;
  imageUrl?: string;
  condition: string;
  location: string;
  coordinates: GeoCoordinates;
  pickupDeadline: string;
  foodSafety?: FoodSafetyDetails;
}

export interface DonationRequest {
  id: string;
  donationId: string;
  donationTitle: string;
  donationCategory: DonationCategory;
  donorName: string;
  receiverId: string;
  receiverName: string;
  requestedQuantity: number;
  allocatedQuantity?: number;
  unit: string;
  pickupLocation: string;
  notes?: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRequestPayload {
  donationId: string;
  requestedQuantity: number;
  notes?: string;
}

export interface ReceiverProfile {
  userId: string;
  name: string;
  organization: string;
  phone: string;
  address: string;
  coordinates: GeoCoordinates;
  requiredCategories: DonationCategory[];
  preferredRadiusKm: number;
  urgencyLevel?: UrgencyLevel;
  beneficiariesCount?: number;
  collectionReady?: boolean;
}

export interface ReceiverRequirement {
  id: string;
  receiverId: string;
  category: DonationCategory;
  requiredQuantity: number;
  fulfilledQuantity: number;
  remainingRequired: number;
  urgency: UrgencyLevel;
  beneficiariesCount: number;
  collectionReady: boolean;
  notes?: string;
  status: RequirementStatus;
  createdAt: string;
}

export interface CreateRequirementPayload {
  category: DonationCategory;
  requiredQuantity: number;
  urgency: UrgencyLevel;
  beneficiariesCount: number;
  collectionReady: boolean;
  notes?: string;
}

export interface ScoreBreakdown {
  urgency: number;
  beneficiaries: number;
  shortageAndCoverage: number;
  expiryPriority: number;
  distanceAndReadiness: number;
  waitFairness: number;
}

export interface MatchRecommendation {
  donationId: string;
  donorName: string;
  title: string;
  category: DonationCategory;
  availableQuantity: number;
  totalQuantity: number;
  requiredQuantity: number;
  unit: string;
  condition: string;
  approximateLocation: string;
  coordinates: GeoCoordinates;
  distanceKm: number;
  pickupDeadline: string;
  expiryTime: string;
  foodSafety?: FoodSafetyDetails;
  matchScore: number;
  scoreBreakdown: ScoreBreakdown;
  reasons: string[];
  alreadyRequested: boolean;
  requirementId?: string;
}

export interface MatchingDiagnostics {
  totalActiveDonations: number;
  expiredFiltered: number;
  categoryMismatchFiltered: number;
  outsideRadiusFiltered: number;
  zeroQuantityFiltered: number;
}

export interface RecommendationsResponse {
  recommendations: MatchRecommendation[];
  preferredRadiusKm: number;
  hasRequirements: boolean;
  diagnostics: MatchingDiagnostics;
}

export interface MatchedReceiver {
  receiverId: string;
  receiverName: string;
  organization: string;
  approximateLocation: string;
  coordinates: GeoCoordinates;
  distanceKm: number;
  requiredQuantity: number;
  urgency: UrgencyLevel;
  beneficiariesCount: number;
  collectionReady: boolean;
  matchScore: number;
  scoreBreakdown: ScoreBreakdown;
  reasons: string[];
  requirementId?: string;
  existingRequestId?: string;
  existingRequestStatus?: string;
  requestedQuantity?: number;
  allocatedQuantity?: number;
}

export interface DonationReceiversResponse {
  donationId: string;
  donationTitle: string;
  category: DonationCategory;
  remainingQuantity: number;
  unit: string;
  matchedReceivers: MatchedReceiver[];
}

export interface AllocateResourcePayload {
  donationId: string;
  receiverId: string;
  allocatedQuantity: number;
  requestId?: string;
  requirementId?: string;
  idempotencyKey?: string;
  notes?: string;
}

export interface ResourceAllocation {
  id: string;
  donationId: string;
  donationTitle: string;
  donationCategory: DonationCategory;
  donorId: string;
  donorName: string;
  receiverId: string;
  receiverName: string;
  requestId?: string;
  requirementId?: string;
  requestedQuantity: number;
  allocatedQuantity: number;
  unit: string;
  distanceKm: number;
  matchScore: number;
  reasons: string[];
  status: AllocationStatus;
  pickupLocation: string;
  approximateLocation: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryStat {
  category: DonationCategory;
  availableUnits: number;
  allocatedUnits: number;
  unfulfilledUnits: number;
}

export interface MatchingSummary {
  availableDonationsCount: number;
  totalAvailableUnits: number;
  totalMatchingRequests: number;
  successfulAllocations: number;
  pendingRequests: number;
  unfulfilledRequirementsCount: number;
  unfulfilledRequiredUnits: number;
  totalBeneficiariesReached: number;
  categoryBreakdown: CategoryStat[];
}

export interface AppNotification {
  id: string;
  eventType: string;
  title: string;
  message: string;
  relatedEntityId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  database: string;
}
