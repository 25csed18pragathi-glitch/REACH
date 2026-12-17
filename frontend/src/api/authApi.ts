import type { AuthResponse, LoginPayload, RegisterPayload, User } from "../types";
import { mockStore } from "../mocks/mockData";
import { apiClient, isEndpointPendingError } from "./client";

export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  try {
    const { data } = await apiClient.post<AuthResponse>("/auth/login", payload);
    return { ...data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return mockStore.login(payload.email, payload.password);
    }
    throw error;
  }
}

export async function registerUser(
  payload: RegisterPayload
): Promise<AuthResponse> {
  try {
    const { data } = await apiClient.post<AuthResponse>(
      "/auth/register",
      payload
    );
    return { ...data, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return mockStore.register(payload);
    }
    throw error;
  }
}

export async function requestPasswordReset(
  email: string
): Promise<{ message: string; isMock: boolean }> {
  try {
    const { data } = await apiClient.post<{ message: string }>(
      "/auth/forgot-password",
      { email }
    );
    return { message: data.message, isMock: false };
  } catch (error) {
    if (isEndpointPendingError(error)) {
      return {
        message: `Password reset instructions simulated for ${email} (backend endpoint pending).`,
        isMock: true,
      };
    }
    throw error;
  }
}

export async function getCurrentUser(): Promise<User> {
  const { data } = await apiClient.get<User>("/auth/me");
  return data;
}
