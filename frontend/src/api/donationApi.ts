import type {
  CreateDonationPayload,
  Donation,
  DonationRequest,
  DonationStatus,
  RequestStatus,
  User,
} from "../types";
import { mockStore } from "../mocks/mockData";
import { apiClient, isEndpointPendingError } from "./client";

export interface ApiResult<T> {
  data: T;
  isMock: boolean;
}

export async function fetchDonorDonations(): Promise<ApiResult<Donation[]>> {
  try {
    const { data } = await apiClient.get<Donation[]>("/donations/my");
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.getDonations(), isMock: true };
    }
    throw error;
  }
}

export async function createDonation(
  payload: CreateDonationPayload,
  user: User | null
): Promise<ApiResult<Donation>> {
  try {
    const { data } = await apiClient.post<Donation>("/donations", payload);
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.createDonation(payload, user), isMock: true };
    }
    throw error;
  }
}

export async function updateDonation(
  id: string,
  payload: Partial<CreateDonationPayload>
): Promise<ApiResult<Donation>> {
  try {
    const { data } = await apiClient.put<Donation>(`/donations/${id}`, payload);
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.updateDonation(id, payload), isMock: true };
    }
    throw error;
  }
}

export async function updateDonationStatus(
  id: string,
  status: DonationStatus
): Promise<ApiResult<Donation>> {
  try {
    const { data } = await apiClient.patch<Donation>(
      `/donations/${id}/status`,
      { status }
    );
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.updateDonationStatus(id, status), isMock: true };
    }
    throw error;
  }
}

export async function deleteDonation(id: string): Promise<ApiResult<null>> {
  try {
    await apiClient.delete(`/donations/${id}`);
    return { data: null, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      mockStore.deleteDonation(id);
      return { data: null, isMock: true };
    }
    throw error;
  }
}

export async function fetchIncomingRequests(): Promise<
  ApiResult<DonationRequest[]>
> {
  try {
    const { data } = await apiClient.get<DonationRequest[]>(
      "/donations/requests"
    );
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return { data: mockStore.getRequests(), isMock: true };
    }
    throw error;
  }
}

export async function updateRequestStatus(
  requestId: string,
  status: RequestStatus
): Promise<ApiResult<DonationRequest>> {
  try {
    const { data } = await apiClient.patch<DonationRequest>(
      `/requests/${requestId}/status`,
      { status }
    );
    return { data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return {
        data: mockStore.updateRequestStatus(requestId, status),
        isMock: true,
      };
    }
    throw error;
  }
}
