import type {
  AllocateResourcePayload,
  DonationReceiversResponse,
  MatchingSummary,
  RecommendationsResponse,
  ResourceAllocation,
} from "../types";
import { apiClient } from "./client";

/**
 * Resource Matching (RM) API client — connects directly to FastAPI backend endpoints.
 */
export async function getMatchingRecommendations(
  radiusKm?: number
): Promise<RecommendationsResponse> {
  const { data } = await apiClient.get<RecommendationsResponse>(
    "/matching/recommendations",
    {
      params: radiusKm ? { radius_km: radiusKm } : undefined,
    }
  );
  return data;
}

export async function getMatchedReceiversForDonation(
  donationId: string
): Promise<DonationReceiversResponse> {
  const { data } = await apiClient.get<DonationReceiversResponse>(
    `/matching/donations/${donationId}/receivers`
  );
  return data;
}

export async function allocateResource(
  payload: AllocateResourcePayload
): Promise<ResourceAllocation> {
  const { data } = await apiClient.post<ResourceAllocation>(
    "/matching/allocate",
    payload
  );
  return data;
}

export async function getMatchingHistory(): Promise<ResourceAllocation[]> {
  const { data } = await apiClient.get<ResourceAllocation[]>(
    "/matching/history"
  );
  return data;
}

export async function getAllocationDetails(
  allocationId: string
): Promise<ResourceAllocation> {
  const { data } = await apiClient.get<ResourceAllocation>(
    `/matching/allocations/${allocationId}`
  );
  return data;
}

export async function getMatchingSummary(): Promise<MatchingSummary> {
  const { data } = await apiClient.get<MatchingSummary>("/matching/summary");
  return data;
}
