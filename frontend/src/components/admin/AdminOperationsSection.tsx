import { AlertTriangle, Bell, CheckCircle2, MapPin, Truck, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  assignVolunteerToDelivery,
  getAdminAllocations,
  getAdminDeliveries,
  getAdminMatchingOverview,
  getAdminNotifications,
  getAdminVolunteers,
  updateAdminDeliveryStatus,
} from "../../api/adminApi";
import { extractApiErrorMessage } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import type {
  AdminAllocationRecord,
  AdminDeliveryRecord,
  AdminMatchingOverview,
  AdminNotificationsResponse,
  AdminVolunteerRecord,
  DeliveryStatus,
  PaginatedResponse,
} from "../../types";
import { MapView, type MapMarkerItem, type MapRouteLine } from "../shared/MapView";
import { Badge, getCategoryTone } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardHeader, StatCard } from "../ui/Card";
import { Input, Select } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { PageLoader } from "../ui/Spinner";
import { EmptyState, ErrorState } from "../ui/StateViews";
import { Table, type TableColumn } from "../ui/Table";
import { PaginationControls } from "./PaginationControls";

const DELIVERY_STATUS_OPTIONS: DeliveryStatus[] = [
  "Assigned",
  "Accepted",
  "Pickup In Progress",
  "Picked Up",
  "In Transit",
  "Delivered",
  "Completed",
  "Failed",
  "Cancelled",
];

export function AdminMatchingSection() {
  const [overview, setOverview] = useState<AdminMatchingOverview | null>(null);
  const [allocations, setAllocations] =
    useState<PaginatedResponse<AdminAllocationRecord> | null>(null);
  const [partialOnly, setPartialOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMatching = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, allocRes] = await Promise.all([
        getAdminMatchingOverview(),
        getAdminAllocations({ partialOnly, page, pageSize: 10 }),
      ]);
      setOverview(ov);
      setAllocations(allocRes);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load matching monitor."));
    } finally {
      setLoading(false);
    }
  }, [partialOnly, page]);

  useEffect(() => {
    loadMatching();
  }, [loadMatching]);

  if (loading && !overview) {
    return <PageLoader label="Loading Resource Matching monitor..." />;
  }
  if (error) {
    return <ErrorState message={error} onRetry={loadMatching} />;
  }
  if (!overview || !allocations) return null;

  const allocCols: TableColumn<AdminAllocationRecord>[] = [
    {
      key: "resource",
      header: "Donation & Donor",
      render: (a) => (
        <div>
          <p className="font-semibold text-slate-900">{a.donationTitle}</p>
          <p className="text-xs text-slate-500">{a.donorName}</p>
        </div>
      ),
    },
    {
      key: "receiver",
      header: "Receiver",
      render: (a) => (
        <div>
          <p className="font-medium text-slate-900">{a.receiverName}</p>
          <p className="text-xs text-slate-500">{a.distanceKm} km</p>
        </div>
      ),
    },
    {
      key: "qty",
      header: "Allocated",
      render: (a) => (
        <div className="flex items-center gap-1.5">
          <span className="font-medium">
            {a.allocatedQuantity} / {a.requestedQuantity} {a.unit}
          </span>
          {a.isPartial && <Badge tone="amber">Partial</Badge>}
        </div>
      ),
    },
    {
      key: "score",
      header: "Match Score & Reasons",
      render: (a) => (
        <div className="space-y-1 max-w-xs">
          <Badge tone="emerald">{a.matchScore}%</Badge>
          {a.reasons[0] && (
            <p className="text-[11px] text-slate-500 truncate">{a.reasons[0]}</p>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (a) => (
        <Badge
          tone={
            a.status === "Completed"
              ? "emerald"
              : a.status === "Cancelled"
                ? "rose"
                : "sky"
          }
        >
          {a.status}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-4 gap-4">
        <StatCard
          label="Live Matches"
          value={overview.liveRecommendations.length}
          helper="Scored pairs via RM engine"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label="Partial Allocations"
          value={overview.partialAllocationsCount}
          helper="Multi-receiver split batches"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="sky"
        />
        <StatCard
          label="Unfulfilled Needs"
          value={overview.unfulfilledRequirementsCount}
          helper="Open receiver requirements"
          icon={<AlertTriangle className="h-5 w-5" />}
          tone="amber"
        />
        <StatCard
          label="Rejected Claims"
          value={overview.rejectedRequestsCount}
          helper="Unsuccessful request matches"
          icon={<AlertTriangle className="h-5 w-5" />}
          tone="slate"
        />
      </div>

      {/* Live Recommendations & Fairness */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Live RM Recommendations"
            subtitle="Scored candidate matches generated by the existing RM scoring engine"
          />
          {overview.liveRecommendations.length === 0 ? (
            <EmptyState
              title="No active match recommendations"
              description="Available surplus matching receiver preferences and radius will appear here."
            />
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {overview.liveRecommendations.slice(0, 10).map((rec, idx) => (
                <div
                  key={`${rec.donationId}-${rec.receiverId}-${idx}`}
                  className="p-3 rounded-xl border border-slate-200 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone={getCategoryTone(rec.category)}>
                        {rec.category}
                      </Badge>
                      <strong className="text-slate-900 text-sm">
                        {rec.donationTitle} → {rec.receiverName}
                      </strong>
                    </div>
                    <Badge tone="emerald">{rec.matchScore}%</Badge>
                  </div>
                  <p className="text-slate-600">
                    {rec.remainingQuantity} {rec.unit} available ·{" "}
                    {rec.distanceKm} km · {rec.urgency} urgency
                  </p>
                  <p className="text-slate-500">
                    {rec.reasons.slice(0, 2).join(" · ")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Distribution Fairness"
            subtitle="Requirement fulfillment coverage across receivers"
          />
          {overview.fairnessMetrics.length === 0 ? (
            <EmptyState
              title="No requirement fairness data"
              description="Receiver requirements will appear here once posted."
            />
          ) : (
            <div className="space-y-3">
              {overview.fairnessMetrics.map((f) => (
                <div key={f.receiverId} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-900">
                      {f.receiverName}
                    </span>
                    <span className="text-slate-600">
                      {f.fulfilled} / {f.required} ({f.coveragePct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${Math.min(100, f.coveragePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Allocation History"
          subtitle="Audited partial and full resource allocations"
          action={
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={partialOnly}
                onChange={(e) => {
                  setPartialOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Partial allocations only
            </label>
          }
        />
        <Table
          columns={allocCols}
          data={allocations.items}
          rowKey={(a) => a.id}
          emptyTitle="No allocations recorded"
          emptyDescription="Completed or active resource allocations appear here."
        />
        <PaginationControls
          page={allocations.page}
          totalPages={allocations.totalPages}
          total={allocations.total}
          pageSize={allocations.pageSize}
          onPageChange={setPage}
        />
      </Card>
    </div>
  );
}

export function AdminDeliveriesSection({
  onRefreshDashboard,
}: {
  onRefreshDashboard?: () => void;
}) {
  const toast = useToast();
  const [data, setData] =
    useState<PaginatedResponse<AdminDeliveryRecord> | null>(null);
  const [volunteers, setVolunteers] = useState<AdminVolunteerRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDelivery, setSelectedDelivery] =
    useState<AdminDeliveryRecord | null>(null);
  const [assignTarget, setAssignTarget] =
    useState<AdminDeliveryRecord | null>(null);
  const [volunteerId, setVolunteerId] = useState("");
  const [assignNotes, setAssignNotes] = useState("");
  const [savingAssign, setSavingAssign] = useState(false);

  const loadDeliveries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [delivRes, volRes] = await Promise.all([
        getAdminDeliveries({
          deliveryStatus: statusFilter,
          page,
          pageSize: 10,
        }),
        getAdminVolunteers({ page: 1, pageSize: 100 }),
      ]);
      setData(delivRes);
      setVolunteers(volRes.items.filter((v) => v.isActive));
      if (!selectedDelivery && delivRes.items.length > 0) {
        setSelectedDelivery(delivRes.items[0]);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load deliveries."));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page, selectedDelivery]);

  useEffect(() => {
    loadDeliveries();
  }, [loadDeliveries]);

  const openAssignModal = (deliv: AdminDeliveryRecord) => {
    setAssignTarget(deliv);
    setVolunteerId(
      deliv.assignedVolunteerId || (volunteers[0]?.id ?? "")
    );
    setAssignNotes(deliv.deliveryNotes || "");
  };

  const handleConfirmAssign = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !volunteerId) return;
    setSavingAssign(true);
    try {
      const updated = await assignVolunteerToDelivery(
        assignTarget.id,
        volunteerId,
        assignNotes.trim() || undefined
      );
      toast.success(
        "Volunteer Assigned",
        `${updated.assignedVolunteerName} assigned to ${updated.donationTitle}.`
      );
      setAssignTarget(null);
      setSelectedDelivery(updated);
      await loadDeliveries();
      onRefreshDashboard?.();
    } catch (err) {
      toast.error("Assignment Failed", extractApiErrorMessage(err));
    } finally {
      setSavingAssign(false);
    }
  };

  const handleStatusChange = async (
    deliv: AdminDeliveryRecord,
    nextStatus: DeliveryStatus
  ) => {
    try {
      const updated = await updateAdminDeliveryStatus(deliv.id, nextStatus);
      toast.success("Delivery Updated", `${deliv.donationTitle} → ${nextStatus}`);
      setSelectedDelivery(updated);
      await loadDeliveries();
      onRefreshDashboard?.();
    } catch (err) {
      toast.error("Status Update Failed", extractApiErrorMessage(err));
    }
  };

  const getDeliveryTone = (st: DeliveryStatus) => {
    if (st === "Completed" || st === "Delivered") return "emerald";
    if (st === "Failed" || st === "Cancelled") return "rose";
    if (st === "Assigned" || st === "Accepted") return "amber";
    return "sky";
  };

  const columns: TableColumn<AdminDeliveryRecord>[] = [
    {
      key: "item",
      header: "Delivery & Route",
      render: (d) => (
        <div>
          <p className="font-semibold text-slate-900">
            {d.donationTitle} ({d.quantity} {d.unit})
          </p>
          <p className="text-xs text-slate-500">
            {d.pickupLocation} → {d.receiverName} ({d.distanceKm} km)
          </p>
        </div>
      ),
    },
    {
      key: "volunteer",
      header: "Assigned Volunteer",
      render: (d) =>
        d.assignedVolunteerName ? (
          <div>
            <p className="font-medium text-slate-900">
              {d.assignedVolunteerName}
            </p>
            {d.assignedVolunteerPhone && (
              <p className="text-xs text-slate-500">
                {d.assignedVolunteerPhone}
              </p>
            )}
          </div>
        ) : (
          <Badge tone="amber">Unassigned</Badge>
        ),
    },
    {
      key: "status",
      header: "Delivery Status",
      render: (d) => (
        <Badge tone={getDeliveryTone(d.deliveryStatus)}>
          {d.deliveryStatus}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "Manage",
      align: "right",
      render: (d) => (
        <div className="inline-flex flex-wrap justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            icon={<MapPin className="h-3.5 w-3.5" />}
            onClick={() => setSelectedDelivery(d)}
          >
            Route
          </Button>
          {d.deliveryStatus !== "Completed" &&
            d.deliveryStatus !== "Cancelled" && (
              <Button
                size="sm"
                variant="primary"
                icon={<UserPlus className="h-3.5 w-3.5" />}
                onClick={() => openAssignModal(d)}
              >
                {d.assignedVolunteerId ? "Reassign" : "Assign"}
              </Button>
            )}
          <select
            aria-label={`Delivery status for ${d.donationTitle}`}
            value={d.deliveryStatus}
            onChange={(e) =>
              handleStatusChange(d, e.target.value as DeliveryStatus)
            }
            className="text-xs border border-slate-300 rounded-lg px-2 py-1 bg-white text-slate-700"
          >
            {DELIVERY_STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      ),
    },
  ];

  const routeMarkers: MapMarkerItem[] = selectedDelivery
    ? [
        {
          id: "pickup",
          coordinates: selectedDelivery.pickupCoordinates,
          title: `Pickup: ${selectedDelivery.donorName}`,
          subtitle: selectedDelivery.pickupLocation,
          tone: "emerald",
        },
        {
          id: "dropoff",
          coordinates: selectedDelivery.deliveryCoordinates,
          title: `Drop-off: ${selectedDelivery.receiverName}`,
          subtitle: `${selectedDelivery.deliveryLocation} (${selectedDelivery.distanceKm} km)`,
          tone: "sky",
        },
      ]
    : [];

  const routeLines: MapRouteLine[] = selectedDelivery
    ? [
        {
          id: selectedDelivery.id,
          from: selectedDelivery.pickupCoordinates,
          to: selectedDelivery.deliveryCoordinates,
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Delivery Monitoring (Static Route & VM Coordination)"
          subtitle="Monitor delivery lifecycle states and assign or reassign volunteers. Live GPS tracking is queued for a future phase."
          action={
            <div className="w-52">
              <Select
                label="Filter Delivery Status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: "ALL", label: "All Statuses" },
                  ...DELIVERY_STATUS_OPTIONS.map((s) => ({
                    value: s,
                    label: s,
                  })),
                ]}
              />
            </div>
          }
        />
      </Card>

      {selectedDelivery && (
        <Card>
          <CardHeader
            title={`Static Route Preview: ${selectedDelivery.donationTitle}`}
            subtitle={`Pickup (${selectedDelivery.pickupLocation}) → Drop-off (${selectedDelivery.receiverName}) · ${selectedDelivery.distanceKm} km`}
            action={
              <Badge tone={getDeliveryTone(selectedDelivery.deliveryStatus)}>
                <Truck className="h-3.5 w-3.5 mr-1 inline" />
                {selectedDelivery.deliveryStatus}
              </Badge>
            }
          />
          <MapView
            center={selectedDelivery.pickupCoordinates}
            zoom={12}
            markers={routeMarkers}
            routes={routeLines}
            heightClassName="h-64"
          />
        </Card>
      )}

      {loading && !data ? (
        <PageLoader label="Loading deliveries..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDeliveries} />
      ) : (
        data && (
          <>
            <Table
              columns={columns}
              data={data.items}
              rowKey={(d) => d.id}
              emptyTitle="No deliveries match this filter"
              emptyDescription="Approved requests and allocated resources appear here for volunteer dispatch."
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

      <Modal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title={
          assignTarget?.assignedVolunteerId
            ? "Reassign Volunteer"
            : "Assign Volunteer"
        }
        subtitle={
          assignTarget
            ? `${assignTarget.donationTitle} → ${assignTarget.receiverName}`
            : undefined
        }
      >
        {assignTarget && (
          <form onSubmit={handleConfirmAssign} className="space-y-4">
            <Select
              label="Select Active Volunteer"
              value={volunteerId}
              onChange={(e) => setVolunteerId(e.target.value)}
              options={
                volunteers.length === 0
                  ? [{ value: "", label: "No active volunteers available" }]
                  : volunteers.map((v) => ({
                      value: v.id,
                      label: `${v.name} (${v.volunteerAvailable ? "Available" : "Busy"} · ${v.activeTasksCount} active)`,
                    }))
              }
            />
            <Input
              label="Dispatch Notes (Optional)"
              placeholder="Pickup timing or handling notes"
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAssignTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!volunteerId}
                loading={savingAssign}
              >
                Confirm Assignment
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function AdminNotificationsSection() {
  const [data, setData] = useState<AdminNotificationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminNotifications();
      setData(res);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load notifications."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  if (loading && !data) {
    return <PageLoader label="Loading alerts & notifications..." />;
  }
  if (error) {
    return <ErrorState message={error} onRetry={loadNotifications} />;
  }
  if (!data) return null;

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <Card className="lg:col-span-6">
        <CardHeader
          title="System Alerts"
          subtitle="Urgent requirements, expired donations, and workflow failures"
        />
        {data.alerts.length === 0 ? (
          <EmptyState
            title="No active alerts"
            description="Platform workflows are operating normally."
          />
        ) : (
          <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
            {data.alerts.map((a) => (
              <div
                key={a.id}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {a.title}
                  </span>
                  <Badge
                    tone={
                      a.severity === "critical"
                        ? "rose"
                        : a.severity === "warning"
                          ? "amber"
                          : "sky"
                    }
                    className="capitalize"
                  >
                    {a.severity}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600">{a.message}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="lg:col-span-6">
        <CardHeader
          title="Platform Notifications Feed"
          subtitle="Deduplicated notifications emitted across matching, requests, and deliveries"
        />
        {data.notifications.length === 0 ? (
          <EmptyState
            title="No notifications recorded"
            description="System-wide deduplicated events appear here."
            icon={<Bell className="h-5 w-5" />}
          />
        ) : (
          <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
            {data.notifications.map((n) => (
              <div
                key={n.id}
                className="p-3 rounded-xl border border-slate-200 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    {n.title}
                  </span>
                  <Badge tone="slate">{n.eventType}</Badge>
                </div>
                <p className="text-xs text-slate-600">{n.message}</p>
                <p className="text-[11px] text-slate-400">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
