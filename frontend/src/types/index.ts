export type UserRole = "donor" | "receiver" | "volunteer";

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
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  database: string;
}
