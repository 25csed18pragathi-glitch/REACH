import type { HealthResponse } from "../types";
import { apiClient } from "./client";

/**
 * Fetches live backend status from GET /health.
 */
export async function getBackendHealth(): Promise<HealthResponse> {
  const { data } = await apiClient.get<HealthResponse>("/health");
  return data;
}
