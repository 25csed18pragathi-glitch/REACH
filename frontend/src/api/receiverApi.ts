import type {
  CreateRequestPayload,
  Donation,
  DonationRequest,
  ReceiverProfile,
  User,
} from "../types";
import { mockStore } from "../mocks/mockData";
import { apiClient, isEndpointPendingError } from "./client";
import type { ApiResult } from "./donationApi";

export async function fetchReceiverProfile(
  user: User | null
): Promise<ApiResult<ReceiverProfile>> {
  try {
    const { data } = await apiClient.get<ReceiverProfile>("/receiver/profile");
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.getReceiverProfile(user), isMock: true };
    }
    throw error;
  }
}

export async function saveReceiverProfile(
  profile: ReceiverProfile
): Promise<ApiResult<ReceiverProfile>> {
  try {
    const { data } = await apiClient.put<ReceiverProfile>(
      "/receiver/profile",
      profile
    );
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.saveReceiverProfile(profile), isMock: true };
    }
    throw error;
  }
}

export async function fetchNearbyDonations(
  profile: ReceiverProfile
): Promise<ApiResult<Donation[]>> {
  try {
    const { data } = await apiClient.get<Donation[]>("/donations/nearby", {
      params: {
        lat: profile.coordinates.lat,
        lng: profile.coordinates.lng,
        radius_km: profile.preferredRadiusKm,
        categories: profile.requiredCategories.join(","),
      },
    });
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.getNearbyDonations(profile), isMock: true };
    }
    throw error;
  }
}

export async function fetchMyRequests(
  user: User | null
): Promise<ApiResult<DonationRequest[]>> {
  try {
    const { data } = await apiClient.get<DonationRequest[]>("/requests/my");
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      const all = mockStore.getRequests();
      const filtered = user
        ? all.filter(
            (r) =>
              r.receiverId === user.id ||
              r.receiverName === (user.organization || user.name)
          )
        : all;
      return { data: filtered.length > 0 ? filtered : all, isMock: true };
    }
    throw error;
  }
}

export async function createDonationRequest(
  payload: CreateRequestPayload,
  user: User | null
): Promise<ApiResult<DonationRequest>> {
  try {
    const { data } = await apiClient.post<DonationRequest>(
      "/requests",
      payload
    );
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.createRequest(payload, user), isMock: true };
    }
    throw error;
  }
}
