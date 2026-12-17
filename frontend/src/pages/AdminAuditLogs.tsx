import { ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { getAdminAuditLogs } from "../api/adminApi";
import { extractApiErrorMessage } from "../api/client";
import { PaginationControls } from "../components/admin/PaginationControls";
import { Badge } from "../components/ui/Badge";
import { Card, CardHeader } from "../components/ui/Card";
import { Select } from "../components/ui/Input";
import { PageLoader } from "../components/ui/Spinner";
import { ErrorState } from "../components/ui/StateViews";
import { Table, type TableColumn } from "../components/ui/Table";
import type { AdminAuditLogRecord, PaginatedResponse } from "../types";

export function AdminAuditLogsSection() {
  const [data, setData] =
    useState<PaginatedResponse<AdminAuditLogRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionFilter, setActionFilter] = useState("ALL");
  const [targetTypeFilter, setTargetTypeFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminAuditLogs({
        action: actionFilter,
        targetType: targetTypeFilter,
        page,
        pageSize: 15,
      });
      setData(res);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load audit logs."));
    } finally {
      setLoading(false);
    }
  }, [actionFilter, targetTypeFilter, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const columns: TableColumn<AdminAuditLogRecord>[] = [
    {
      key: "time",
      header: "Timestamp",
      render: (log) => (
        <span className="text-xs text-slate-500 whitespace-nowrap">
          {new Date(log.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: "admin",
      header: "Admin",
      render: (log) => (
        <div>
          <p className="font-semibold text-slate-900">{log.adminName}</p>
          {log.adminEmail && (
            <p className="text-xs text-slate-500">{log.adminEmail}</p>
          )}
        </div>
      ),
    },
    {
      key: "action",
      header: "Action",
      render: (log) => (
        <Badge
          tone={
            log.action.includes("SUSPEND")
              ? "rose"
              : log.action.includes("ASSIGN")
                ? "sky"
                : "emerald"
          }
        >
          {log.action}
        </Badge>
      ),
    },
    {
      key: "target",
      header: "Affected Entity",
      render: (log) => (
        <span className="text-xs font-mono text-slate-700">
          {log.targetType}: {log.targetId}
        </span>
      ),
    },
    {
      key: "details",
      header: "Details",
      render: (log) => (
        <span className="text-xs text-slate-600 block max-w-md truncate">
          {typeof log.details === "string"
            ? log.details
            : log.details
              ? JSON.stringify(log.details)
              : "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Admin Activity & Audit Logs"
          subtitle="Immutable audit trail for account status updates, volunteer assignments, and admin overrides."
          action={
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Only
            </span>
          }
        />

        <div className="grid sm:grid-cols-2 gap-4">
          <Select
            label="Filter by Action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: "ALL", label: "All Actions" },
              { value: "USER_ACTIVATED", label: "USER_ACTIVATED" },
              { value: "USER_DEACTIVATED", label: "USER_DEACTIVATED" },
              { value: "USER_SUSPENDED", label: "USER_SUSPENDED" },
              { value: "USER_RESTORED", label: "USER_RESTORED" },
              { value: "VOLUNTEER_ASSIGNED", label: "VOLUNTEER_ASSIGNED" },
              { value: "VOLUNTEER_REASSIGNED", label: "VOLUNTEER_REASSIGNED" },
              {
                value: "VOLUNTEER_AVAILABILITY_UPDATED",
                label: "VOLUNTEER_AVAILABILITY_UPDATED",
              },
              { value: "DELIVERY_STATUS_UPDATED", label: "DELIVERY_STATUS_UPDATED" },
              { value: "DONATION_STATUS_UPDATED", label: "DONATION_STATUS_UPDATED" },
            ]}
          />
          <Select
            label="Filter by Target Type"
            value={targetTypeFilter}
            onChange={(e) => {
              setTargetTypeFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: "ALL", label: "All Target Types" },
              { value: "user", label: "User" },
              { value: "volunteer", label: "Volunteer" },
              { value: "delivery", label: "Delivery" },
              { value: "donation", label: "Donation" },
            ]}
          />
        </div>
      </Card>

      {loading && !data ? (
        <PageLoader label="Loading audit trail..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadLogs} />
      ) : (
        data && (
          <>
            <Table
              columns={columns}
              data={data.items}
              rowKey={(l) => l.id}
              emptyTitle="No audit logs recorded yet"
              emptyDescription="Administrative operations such as suspensions, assignments, and status updates appear here."
            />
            <PaginationControls
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              pageSize={data.pageSize}
              onPageChange={setPage}
            />
          </>
        )
      )}
    </div>
  );
}

export default AdminAuditLogsSection;
