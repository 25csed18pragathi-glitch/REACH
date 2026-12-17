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
  volunteerAvailable?: boolean;
  maxTravelKm?: number;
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
  coordinates?: GeoCoordinates;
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

export type AccountStatus = "active" | "inactive" | "suspended";

export type DeliveryStatus =
  | "Assigned"
  | "Accepted"
  | "Pickup In Progress"
  | "Picked Up"
  | "In Transit"
  | "Delivered"
  | "Completed"
  | "Failed"
  | "Cancelled";

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AdminUserRecord extends User {
  isActive: boolean;
  accountStatus: AccountStatus;
  suspensionReason?: string | null;
  suspendedAt?: string | null;
  volunteerAvailable: boolean;
  createdAt: string;
}

export interface AdminUserDetail {
  user: AdminUserRecord;
  donationsCount: number;
  requestsCount: number;
  allocationsCount: number;
  volunteerDeliveriesCount: number;
  recentDonations: Donation[];
  recentRequests: DonationRequest[];
  recentAllocations: ResourceAllocation[];
  volunteerDeliveries: AdminDeliveryRecord[];
  auditHistory: Array<{
    id: string;
    action: string;
    adminName: string;
    details?: string | null;
    createdAt: string;
  }>;
}

export interface AdminDonorRecord extends AdminUserRecord {
  totalDonations: number;
  activeDonations: number;
  completedDonations: number;
  expiredDonations: number;
  totalUnitsPosted: number;
  distributedUnits: number;
  isInactiveDonor: boolean;
  issuesCount: number;
}

export interface AdminDonorDetail {
  donor: AdminUserRecord;
  stats: {
    totalDonations: number;
    activeDonations: number;
    completedDonations: number;
    expiredDonations: number;
    rejectedRequestsCount: number;
    totalUnitsPosted: number;
    distributedUnits: number;
  };
  donations: Donation[];
  issues: Array<{
    id: string;
    type: string;
    severity: string;
    message: string;
    createdAt: string;
  }>;
}

export interface AdminReceiverRecord extends AdminUserRecord {
  urgencyLevel: UrgencyLevel;
  beneficiariesCount: number;
  preferredRadiusKm: number;
  collectionReady: boolean;
  openRequirementsCount: number;
  fulfilledRequirementsCount: number;
  submittedRequestsCount: number;
  allocationsCount: number;
  hasUrgentNeeds: boolean;
}

export interface AdminReceiverDetail {
  receiver: AdminUserRecord;
  profile: ReceiverProfile;
  requirements: ReceiverRequirement[];
  requests: DonationRequest[];
  allocations: ResourceAllocation[];
}

export interface AdminVolunteerRecord {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  organization?: string | null;
  address?: string | null;
  isActive: boolean;
  accountStatus: AccountStatus;
  volunteerAvailable: boolean;
  activeTasksCount: number;
  completedDeliveriesCount: number;
  failedTasksCount: number;
  cancelledTasksCount: number;
  totalAssignedCount: number;
  completionRate: number;
  createdAt: string;
}

export interface AdminVolunteerDetail {
  volunteer: AdminVolunteerRecord;
  deliveries: AdminDeliveryRecord[];
}

export interface AdminDonationRecord extends Donation {
  requestsCount: number;
  allocationsCount: number;
  isExpired: boolean;
  effectiveExpiry: string;
}

export interface AdminDonationDetail {
  donation: Donation;
  requests: DonationRequest[];
  allocations: ResourceAllocation[];
}

export interface AdminAllocationRecord extends ResourceAllocation {
  isPartial: boolean;
  deliveryStatus?: DeliveryStatus | null;
  assignedVolunteerId?: string | null;
}

export interface AdminDeliveryRecord {
  id: string;
  sourceType: "allocation" | "request";
  sourceId: string;
  allocationId?: string | null;
  requestId?: string | null;
  donationId: string;
  donationTitle: string;
  donationCategory: DonationCategory;
  quantity: number;
  unit: string;
  donorId: string;
  donorName: string;
  pickupLocation: string;
  approximatePickupLocation?: string;
  pickupCoordinates: GeoCoordinates;
  receiverId: string;
  receiverName: string;
  deliveryLocation: string;
  approximateDeliveryLocation?: string;
  deliveryCoordinates: GeoCoordinates;
  distanceKm: number;
  estimatedMinutes?: number;
  navigationUrl?: string | null;
  distanceToPickupKm?: number;
  assignedVolunteerId?: string | null;
  assignedVolunteerName?: string | null;
  assignedVolunteerPhone?: string | null;
  liveLocationEnabled?: boolean;
  volunteerCoordinates?: GeoCoordinates | null;
  volunteerLocationUpdatedAt?: string | null;
  deliveryStatus: DeliveryStatus;
  workflowStatus: string;
  deliveryNotes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MatchedVolunteer {
  id: string;
  name: string;
  organization?: string | null;
  approximateLocation: string;
  volunteerAvailable: boolean;
  maxTravelKm: number;
  activeTasksCount: number;
  distanceToPickupKm: number;
  deliveryDistanceKm: number;
  totalRouteKm: number;
  estimatedMinutes: number;
  suitabilityScore: number;
}

export interface AdminAlert {
  id: string;
  severity: "critical" | "warning" | "info";
  category: string;
  title: string;
  message: string;
  relatedEntityId?: string | null;
  createdAt: string;
}

export interface AdminDashboardData {
  kpis: {
    totalUsers: number;
    totalDonors: number;
    totalReceivers: number;
    totalVolunteers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalDonations: number;
    totalFoodDonations: number;
    availableDonations: number;
    pendingRequests: number;
    approvedRequests: number;
    successfulAllocations: number;
    activeDeliveries: number;
    completedDeliveries: number;
    cancelledDonations: number;
    expiredDonations: number;
    totalResourcesDistributed: number;
    estimatedFoodWastagePrevented: number;
  };
  charts: {
    userRegistrationTrends: Array<{
      date: string;
      donors: number;
      receivers: number;
      volunteers: number;
      total: number;
    }>;
    donationsOverTime: Array<{
      date: string;
      count: number;
      units: number;
      foodCount: number;
    }>;
    resourceDistributionByCategory: CategoryStat[];
    donationStatusDistribution: Array<{ status: string; count: number }>;
    requestsVsAllocations: Array<{
      category: string;
      requests: number;
      allocations: number;
    }>;
    volunteerPerformance: Array<{
      name: string;
      activeTasks: number;
      completedDeliveries: number;
      failedOrCancelled: number;
      completionRate: number;
    }>;
    monthlyFoodDistributionTrends: Array<{
      month: string;
      donatedUnits: number;
      distributedUnits: number;
    }>;
  };
  recentActivities: Array<{
    id: string;
    type: string;
    title: string;
    description: string;
    timestamp: string;
  }>;
  alerts: AdminAlert[];
}

export interface AdminMatchingOverview {
  liveRecommendations: Array<{
    donationId: string;
    donationTitle: string;
    category: DonationCategory;
    remainingQuantity: number;
    unit: string;
    receiverId: string;
    receiverName: string;
    urgency: UrgencyLevel;
    distanceKm: number;
    matchScore: number;
    scoreBreakdown: ScoreBreakdown;
    reasons: string[];
    requirementId?: string | null;
  }>;
  unfulfilledRequirements: Array<
    ReceiverRequirement & { receiverName: string }
  >;
  rejectedRequests: DonationRequest[];
  partialAllocations: ResourceAllocation[];
  fairnessMetrics: Array<{
    receiverId: string;
    receiverName: string;
    required: number;
    fulfilled: number;
    coveragePct: number;
  }>;
  rejectedRequestsCount: number;
  partialAllocationsCount: number;
  unfulfilledRequirementsCount: number;
}

export interface AdminNotificationsResponse {
  notifications: AppNotification[];
  alerts: AdminAlert[];
}

export interface AdminReportResponse {
  filters: {
    period: "daily" | "weekly" | "monthly";
    startDate?: string | null;
    endDate?: string | null;
    category: string;
  };
  summary: {
    totalDonations: number;
    totalDonatedUnits: number;
    totalRequests: number;
    successfulAllocations: number;
    totalDistributedUnits: number;
    expiredResourcesCount: number;
    expiredUnits: number;
    estimatedFoodWastagePrevented: number;
    deliveryCompletionRate: number;
    totalDeliveries: number;
    completedDeliveries: number;
  };
  timeline: Array<{
    period: string;
    donationsCount: number;
    donatedUnits: number;
    requestsCount: number;
    allocationsCount: number;
    allocatedUnits: number;
    expiredUnits: number;
  }>;
  donorContributions: Array<{
    donorId: string;
    donorName: string;
    donationsCount: number;
    totalUnits: number;
    distributedUnits: number;
  }>;
  volunteerPerformance: AdminVolunteerRecord[];
  expiredResources: Donation[];
}

export interface AdminAuditLogRecord {
  id: string;
  adminId: string;
  adminName: string;
  adminEmail?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown> | string | null;
  createdAt: string;
}
