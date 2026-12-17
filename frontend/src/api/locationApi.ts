import type {
  AdminDeliveryRecord,
  DeliveryStatus,
  GeoCoordinates,
  MatchedVolunteer,
  User,
} from "../types";
import { apiClient } from "./client";

export async function updateMyLocation(payload: {
  address?: string;
  coordinates: GeoCoordinates;
  volunteerAvailable?: boolean;
  maxTravelKm?: number;
}): Promise<User> {
  const { data } = await apiClient.put<User>("/location/me", payload);
  return data;
}

export async function getMatchedVolunteersForLocation(params: {
  pickupLat: number;
  pickupLng: number;
  dropoffLat?: number;
  dropoffLng?: number;
  maxDistanceKm?: number;
}): Promise<MatchedVolunteer[]> {
  const { data } = await apiClient.get<MatchedVolunteer[]>(
    "/location/volunteers/match",
    {
      params: {
        pickup_lat: params.pickupLat,
        pickup_lng: params.pickupLng,
        dropoff_lat: params.dropoffLat,
        dropoff_lng: params.dropoffLng,
        max_distance_km: params.maxDistanceKm,
      },
    }
  );
  return data;
}

export async function getMatchedVolunteersForDonation(
  donationId: string,
  receiverId?: string
): Promise<{
  donationId: string;
  donationTitle: string;
  pickupCoordinates: GeoCoordinates;
  matchedVolunteers: MatchedVolunteer[];
}> {
  const { data } = await apiClient.get(
    `/location/donations/${donationId}/volunteers`,
    {
      params: receiverId ? { receiver_id: receiverId } : undefined,
    }
  );
  return data;
}

export async function fetchDeliveries(
  deliveryStatus?: string
): Promise<AdminDeliveryRecord[]> {
  const { data } = await apiClient.get<AdminDeliveryRecord[]>(
    "/location/deliveries",
    {
      params:
        deliveryStatus && deliveryStatus !== "ALL"
          ? { delivery_status: deliveryStatus }
          : undefined,
    }
  );
  return data;
}

export async function fetchDeliveryDetail(
  deliveryId: string
): Promise<AdminDeliveryRecord> {
  const { data } = await apiClient.get<AdminDeliveryRecord>(
    `/location/deliveries/${encodeURIComponent(deliveryId)}`
  );
  return data;
}

export async function assignOrClaimDelivery(
  deliveryId: string,
  payload: { volunteerId?: string; notes?: string } = {}
): Promise<AdminDeliveryRecord> {
  const { data } = await apiClient.post<AdminDeliveryRecord>(
    `/location/deliveries/${encodeURIComponent(deliveryId)}/assign`,
    payload
  );
  return data;
}

export async function updateDeliveryLifecycleStatus(
  deliveryId: string,
  deliveryStatus: DeliveryStatus,
  notes?: string
): Promise<AdminDeliveryRecord> {
  const { data } = await apiClient.patch<AdminDeliveryRecord>(
    `/location/deliveries/${encodeURIComponent(deliveryId)}/status`,
    { deliveryStatus, notes }
  );
  return data;
}

export async function updateLiveLocationSharing(
  deliveryId: string,
  payload: { liveLocationEnabled: boolean; coordinates?: GeoCoordinates }
): Promise<AdminDeliveryRecord> {
  const { data } = await apiClient.patch<AdminDeliveryRecord>(
    `/location/deliveries/${encodeURIComponent(deliveryId)}/live-location`,
    payload
  );
  return data;
}
