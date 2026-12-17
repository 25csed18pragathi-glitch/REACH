import type { AppNotification } from "../types";
import { apiClient } from "./client";

export async function fetchNotifications(): Promise<AppNotification[]> {
  const { data } = await apiClient.get<AppNotification[]>("/notifications");
  return data;
}

export async function markNotificationRead(
  notificationId: string
): Promise<AppNotification> {
  const { data } = await apiClient.patch<AppNotification>(
    `/notifications/${notificationId}/read`
  );
  return data;
}

export async function markAllNotificationsRead(): Promise<{ markedRead: number }> {
  const { data } = await apiClient.patch<{ markedRead: number }>(
    "/notifications/read-all"
  );
  return data;
}
