import { Eye, RotateCcw, ShieldAlert, UserCheck, UserX } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  getAdminUserDetail,
  getAdminUsers,
  updateAdminUserStatus,
} from "../api/adminApi";
import { extractApiErrorMessage } from "../api/client";
import { PaginationControls } from "../components/admin/PaginationControls";
import { SearchFilterBar } from "../components/shared/SearchFilterBar";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { PageLoader } from "../components/ui/Spinner";
import { ErrorState } from "../components/ui/StateViews";
import { Table, type TableColumn } from "../components/ui/Table";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type {
  AccountStatus,
  AdminUserDetail,
  AdminUserRecord,
  PaginatedResponse,
} from "../types";

export function AdminUsersSection({
  onRefreshDashboard,
}: {
  onRefreshDashboard?: () => void;
}) {
  const { user: currentAdmin } = useAuth();
  const toast = useToast();

  const [data, setData] = useState<PaginatedResponse<AdminUserRecord> | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const [detailTarget, setDetailTarget] = useState<AdminUserDetail | null>(
    null
  );
  const [statusAction, setStatusAction] = useState<{
    user: AdminUserRecord;
    nextStatus: AccountStatus;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminUsers({
        search,
        role: roleFilter,
        accountStatus: statusFilter,
        page,
        pageSize: 10,
      });
      setData(res);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load users."));
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, page]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleInspect = async (userId: string) => {
    try {
      const detail = await getAdminUserDetail(userId);
      setDetailTarget(detail);
    } catch (err) {
      toast.error("Failed to load profile", extractApiErrorMessage(err));
    }
  };

  const handleConfirmStatusChange = async (e: FormEvent) => {
    e.preventDefault();
    if (!statusAction) return;
    if (statusAction.nextStatus === "suspended" && !reason.trim()) {
      toast.error("Reason required", "Provide a clear reason for suspension.");
      return;
    }
    setSubmitting(true);
    try {
      const updated = await updateAdminUserStatus(
        statusAction.user.id,
        statusAction.nextStatus,
        reason.trim() || undefined
      );
      toast.success(
        "Account Updated",
        `${updated.name} is now ${updated.accountStatus}.`
      );
      setStatusAction(null);
      setReason("");
      await loadUsers();
      onRefreshDashboard?.();
    } catch (err) {
      toast.error("Action Failed", extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusTone = (status: AccountStatus) => {
    if (status === "active") return "emerald";
    if (status === "suspended") return "rose";
    return "amber";
  };

  const columns: TableColumn<AdminUserRecord>[] = [
    {
      key: "name",
      header: "User",
      render: (u) => (
        <div>
          <p className="font-semibold text-slate-900">{u.name}</p>
          <p className="text-xs text-slate-500">
            {u.email}
            {u.phone ? ` · ${u.phone}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (u) => (
        <Badge tone="sky" className="capitalize">
          {u.role}
        </Badge>
      ),
    },
    {
      key: "org",
      header: "Organization",
      render: (u) => (
        <span className="text-xs text-slate-600">
          {u.organization || "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Account Status",
      render: (u) => (
        <div>
          <Badge tone={getStatusTone(u.accountStatus)} className="capitalize">
            {u.accountStatus}
          </Badge>
          {u.suspensionReason && (
            <p className="text-[11px] text-rose-600 mt-1 max-w-[180px] truncate">
              {u.suspensionReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "created",
      header: "Registered",
      render: (u) => (
        <span className="text-xs text-slate-500">
          {new Date(u.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (u) => {
        const isSelf = u.id === currentAdmin?.id;
        const isProtectedAdmin = u.role === "admin";
        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
            <Button
              size="sm"
              variant="outline"
              icon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => handleInspect(u.id)}
            >
              Profile
            </Button>
            {!isSelf && !isProtectedAdmin && (
              <>
                {u.accountStatus !== "active" ? (
                  <Button
                    size="sm"
                    variant="primary"
                    icon={
                      u.accountStatus === "suspended" ? (
                        <RotateCcw className="h-3.5 w-3.5" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5" />
                      )
                    }
                    onClick={() => {
                      setReason("");
                      setStatusAction({ user: u, nextStatus: "active" });
                    }}
                  >
                    {u.accountStatus === "suspended" ? "Restore" : "Activate"}
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<UserX className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setReason("");
                        setStatusAction({ user: u, nextStatus: "inactive" });
                      }}
                    >
                      Deactivate
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      icon={<ShieldAlert className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setReason("");
                        setStatusAction({ user: u, nextStatus: "suspended" });
                      }}
                    >
                      Suspend
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="User Account Management"
          subtitle="Search, inspect profiles & activity history, and manage account status safely."
        />
        <SearchFilterBar
          searchQuery={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search by name, email, phone, or organization..."
          categoryFilter={roleFilter}
          onCategoryChange={(val) => {
            setRoleFilter(val);
            setPage(1);
          }}
          categoryOptions={[
            { value: "ALL", label: "All Roles" },
            { value: "donor", label: "Donor" },
            { value: "receiver", label: "Receiver" },
            { value: "volunteer", label: "Volunteer" },
            { value: "admin", label: "Admin" },
          ]}
          statusFilter={statusFilter}
          onStatusChange={(val) => {
            setStatusFilter(val);
            setPage(1);
          }}
          statusOptions={[
            { value: "ALL", label: "All Statuses" },
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
            { value: "suspended", label: "Suspended" },
          ]}
          onReset={() => {
            setSearch("");
            setRoleFilter("ALL");
            setStatusFilter("ALL");
            setPage(1);
          }}
        />
      </Card>

      {loading && !data ? (
        <PageLoader label="Loading registered users..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadUsers} />
      ) : (
        data && (
          <>
            <Table
              columns={columns}
              data={data.items}
              rowKey={(u) => u.id}
              emptyTitle="No matching users found"
              emptyDescription="Try adjusting your search query, role, or account status filter."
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

      {/* User Profile & Activity History Modal */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget?.user.name || "User Profile"}
        subtitle={
          detailTarget
            ? `${detailTarget.user.email} · ${detailTarget.user.role.toUpperCase()}`
            : undefined
        }
        size="xl"
      >
        {detailTarget && (
          <div className="space-y-5 text-sm">
            <div className="grid sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
              <div>
                <span className="text-slate-500 block">Organization</span>
                <strong className="text-slate-900">
                  {detailTarget.user.organization || "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Phone</span>
                <strong className="text-slate-900">
                  {detailTarget.user.phone || "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Registered</span>
                <strong className="text-slate-900">
                  {new Date(detailTarget.user.createdAt).toLocaleString()}
                </strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 block">Address</span>
                <strong className="text-slate-900">
                  {detailTarget.user.address || "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Account Status</span>
                <Badge
                  tone={getStatusTone(detailTarget.user.accountStatus)}
                  className="capitalize mt-0.5"
                >
                  {detailTarget.user.accountStatus}
                </Badge>
              </div>
            </div>

            <div className="grid sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Donations</p>
                <p className="text-lg font-bold text-slate-900">
                  {detailTarget.donationsCount}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Requests</p>
                <p className="text-lg font-bold text-slate-900">
                  {detailTarget.requestsCount}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Allocations</p>
                <p className="text-lg font-bold text-slate-900">
                  {detailTarget.allocationsCount}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Deliveries</p>
                <p className="text-lg font-bold text-slate-900">
                  {detailTarget.volunteerDeliveriesCount}
                </p>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Admin Audit History for Account
              </h4>
              {detailTarget.auditHistory.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No administrative actions recorded for this user.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {detailTarget.auditHistory.map((h) => (
                    <div
                      key={h.id}
                      className="p-2.5 rounded-lg border border-slate-200 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <strong className="text-slate-900">{h.action}</strong>{" "}
                        <span className="text-slate-500">by {h.adminName}</span>
                        {h.details && (
                          <p className="text-slate-600 mt-0.5 truncate max-w-md">
                            {h.details}
                          </p>
                        )}
                      </div>
                      <span className="text-slate-400 shrink-0">
                        {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Account Status Confirmation Modal */}
      <Modal
        open={Boolean(statusAction)}
        onClose={() => setStatusAction(null)}
        title={
          statusAction
            ? `${
                statusAction.nextStatus === "suspended"
                  ? "Suspend"
                  : statusAction.nextStatus === "inactive"
                    ? "Deactivate"
                    : "Activate / Restore"
              } Account`
            : "Update Account"
        }
        subtitle={
          statusAction
            ? `${statusAction.user.name} (${statusAction.user.email})`
            : undefined
        }
      >
        {statusAction && (
          <form onSubmit={handleConfirmStatusChange} className="space-y-4">
            <p className="text-sm text-slate-600">
              Are you sure you want to change{" "}
              <strong className="text-slate-900">
                {statusAction.user.name}
              </strong>
              &apos;s account status to{" "}
              <strong className="capitalize">{statusAction.nextStatus}</strong>?
              This action is recorded in the admin audit log.
            </p>

            <Input
              label={
                statusAction.nextStatus === "suspended"
                  ? "Suspension Reason"
                  : "Reason / Notes (Optional)"
              }
              required={statusAction.nextStatus === "suspended"}
              placeholder={
                statusAction.nextStatus === "suspended"
                  ? "Explain policy or operational reason for suspension"
                  : "Optional audit note"
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStatusAction(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={
                  statusAction.nextStatus === "suspended" ? "danger" : "primary"
                }
                loading={submitting}
              >
                Confirm Change
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export default AdminUsersSection;
