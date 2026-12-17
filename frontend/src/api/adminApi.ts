import type {
  AccountStatus,
  AdminAllocationRecord,
  AdminAuditLogRecord,
  AdminDashboardData,
  AdminDeliveryRecord,
  AdminDonationDetail,
  AdminDonationRecord,
  AdminDonorDetail,
  AdminDonorRecord,
  AdminMatchingOverview,
  AdminNotificationsResponse,
  AdminReceiverDetail,
  AdminReceiverRecord,
  AdminReportResponse,
  AdminUserDetail,
  AdminUserRecord,
  AdminVolunteerDetail,
  AdminVolunteerRecord,
  DeliveryStatus,
  Donation,
  DonationStatus,
  PaginatedResponse,
} from "../types";
import { apiClient } from "./client";

export async function getAdminDashboard(): Promise<AdminDashboardData> {
  const { data } = await apiClient.get<AdminDashboardData>("/admin/dashboard");
  return data;
}

export async function getAdminUsers(params: {
  search?: string;
  role?: string;
  accountStatus?: string;
  isActive?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminUserRecord>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminUserRecord>>(
    "/admin/users",
    {
      params: {
        search: params.search || undefined,
        role: params.role && params.role !== "ALL" ? params.role : undefined,
        account_status:
          params.accountStatus && params.accountStatus !== "ALL"
            ? params.accountStatus
            : undefined,
        is_active: params.isActive,
        page: params.page ?? 1,
        page_size: params.pageSize ?? 15,
      },
    }
  );
  return data;
}

export async function getAdminUserDetail(
  userId: string
): Promise<AdminUserDetail> {
  const { data } = await apiClient.get<AdminUserDetail>(
    `/admin/users/${userId}`
  );
  return data;
}

export async function updateAdminUserStatus(
  userId: string,
  status: AccountStatus,
  reason?: string
): Promise<AdminUserRecord> {
  const { data } = await apiClient.patch<AdminUserRecord>(
    `/admin/users/${userId}/status`,
    { status, reason }
  );
  return data;
}

export async function getAdminDonors(params: {
  search?: string;
  inactiveOnly?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminDonorRecord>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminDonorRecord>>(
    "/admin/donors",
    {
      params: {
        search: params.search || undefined,
        inactive_only: params.inactiveOnly || undefined,
        page: params.page ?? 1,
        page_size: params.pageSize ?? 15,
      },
    }
  );
  return data;
}

export async function getAdminDonorDetail(
  donorId: string
): Promise<AdminDonorDetail> {
  const { data } = await apiClient.get<AdminDonorDetail>(
    `/admin/donors/${donorId}`
  );
  return data;
}

export async function getAdminReceivers(params: {
  search?: string;
  urgentOnly?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminReceiverRecord>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminReceiverRecord>>(
    "/admin/receivers",
    {
      params: {
        search: params.search || undefined,
        urgent_only: params.urgentOnly || undefined,
        page: params.page ?? 1,
        page_size: params.pageSize ?? 15,
      },
    }
  );
  return data;
}

export async function getAdminReceiverDetail(
  receiverId: string
): Promise<AdminReceiverDetail> {
  const { data } = await apiClient.get<AdminReceiverDetail>(
    `/admin/receivers/${receiverId}`
  );
  return data;
}

export async function getAdminVolunteers(params: {
  search?: string;
  available?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminVolunteerRecord>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminVolunteerRecord>>(
    "/admin/volunteers",
    {
      params: {
        search: params.search || undefined,
        available: params.available,
        page: params.page ?? 1,
        page_size: params.pageSize ?? 15,
      },
    }
  );
  return data;
}

export async function getAdminVolunteerDetail(
  volunteerId: string
): Promise<AdminVolunteerDetail> {
  const { data } = await apiClient.get<AdminVolunteerDetail>(
    `/admin/volunteers/${volunteerId}`
  );
  return data;
}

export async function updateAdminVolunteerAvailability(
  volunteerId: string,
  available: boolean,
  reason?: string
): Promise<AdminVolunteerRecord> {
  const { data } = await apiClient.patch<AdminVolunteerRecord>(
    `/admin/volunteers/${volunteerId}/availability`,
    { available, reason }
  );
  return data;
}

export async function getAdminDonations(params: {
  search?: string;
  category?: string;
  status?: string;
  unallocatedOnly?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminDonationRecord>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminDonationRecord>>(
    "/admin/donations",
    {
      params: {
        search: params.search || undefined,
        category:
          params.category && params.category !== "ALL"
            ? params.category
            : undefined,
        status:
          params.status && params.status !== "ALL" ? params.status : undefined,
        unallocated_only: params.unallocatedOnly || undefined,
        page: params.page ?? 1,
        page_size: params.pageSize ?? 15,
      },
    }
  );
  return data;
}

export async function getAdminDonationDetail(
  donationId: string
): Promise<AdminDonationDetail> {
  const { data } = await apiClient.get<AdminDonationDetail>(
    `/admin/donations/${donationId}`
  );
  return data;
}

export async function updateAdminDonationStatus(
  donationId: string,
  status: DonationStatus,
  reason?: string
): Promise<Donation> {
  const { data } = await apiClient.patch<Donation>(
    `/admin/donations/${donationId}/status`,
    { status, reason }
  );
  return data;
}

export async function getAdminAllocations(params: {
  status?: string;
  category?: string;
  partialOnly?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminAllocationRecord>> {
  const { data } = await apiClient.get<
    PaginatedResponse<AdminAllocationRecord>
  >("/admin/allocations", {
    params: {
      status:
        params.status && params.status !== "ALL" ? params.status : undefined,
      category:
        params.category && params.category !== "ALL"
          ? params.category
          : undefined,
      partial_only: params.partialOnly || undefined,
      page: params.page ?? 1,
      page_size: params.pageSize ?? 15,
    },
  });
  return data;
}

export async function getAdminMatchingOverview(): Promise<AdminMatchingOverview> {
  const { data } = await apiClient.get<AdminMatchingOverview>(
    "/admin/matching/overview"
  );
  return data;
}

export async function getAdminDeliveries(params: {
  deliveryStatus?: string;
  volunteerId?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminDeliveryRecord>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminDeliveryRecord>>(
    "/admin/deliveries",
    {
      params: {
        delivery_status:
          params.deliveryStatus && params.deliveryStatus !== "ALL"
            ? params.deliveryStatus
            : undefined,
        volunteer_id: params.volunteerId || undefined,
        page: params.page ?? 1,
        page_size: params.pageSize ?? 15,
      },
    }
  );
  return data;
}

export async function assignVolunteerToDelivery(
  deliveryId: string,
  volunteerId: string,
  notes?: string
): Promise<AdminDeliveryRecord> {
  const { data } = await apiClient.patch<AdminDeliveryRecord>(
    `/admin/deliveries/${encodeURIComponent(deliveryId)}/assign`,
    { volunteerId, notes }
  );
  return data;
}

export async function updateAdminDeliveryStatus(
  deliveryId: string,
  deliveryStatus: DeliveryStatus,
  notes?: string
): Promise<AdminDeliveryRecord> {
  const { data } = await apiClient.patch<AdminDeliveryRecord>(
    `/admin/deliveries/${encodeURIComponent(deliveryId)}/status`,
    { deliveryStatus, notes }
  );
  return data;
}

export async function getAdminNotifications(): Promise<AdminNotificationsResponse> {
  const { data } = await apiClient.get<AdminNotificationsResponse>(
    "/admin/notifications"
  );
  return data;
}

export async function getAdminReports(params: {
  period: "daily" | "weekly" | "monthly";
  startDate?: string;
  endDate?: string;
  category?: string;
}): Promise<AdminReportResponse> {
  const { data } = await apiClient.get<AdminReportResponse>("/admin/reports", {
    params: {
      period: params.period,
      start_date: params.startDate || undefined,
      end_date: params.endDate || undefined,
      category:
        params.category && params.category !== "ALL"
          ? params.category
          : undefined,
    },
  });
  return data;
}

export async function downloadAdminReportCsv(params: {
  period: "daily" | "weekly" | "monthly";
  startDate?: string;
  endDate?: string;
  category?: string;
}): Promise<Blob> {
  const { data } = await apiClient.get<Blob>("/admin/reports/export", {
    params: {
      period: params.period,
      start_date: params.startDate || undefined,
      end_date: params.endDate || undefined,
      category:
        params.category && params.category !== "ALL"
          ? params.category
          : undefined,
    },
    responseType: "blob",
  });
  return data;
}

export async function getAdminAuditLogs(params: {
  action?: string;
  targetType?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminAuditLogRecord>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminAuditLogRecord>>(
    "/admin/audit-logs",
    {
      params: {
        action:
          params.action && params.action !== "ALL" ? params.action : undefined,
        target_type:
          params.targetType && params.targetType !== "ALL"
            ? params.targetType
            : undefined,
        page: params.page ?? 1,
        page_size: params.pageSize ?? 20,
      },
    }
  );
  return data;
}
