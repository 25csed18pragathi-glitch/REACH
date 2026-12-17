import { AlertCircle, Eye } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  getAdminDonationDetail,
  getAdminDonations,
  updateAdminDonationStatus,
} from "../api/adminApi";
import { extractApiErrorMessage } from "../api/client";
import { PaginationControls } from "../components/admin/PaginationControls";
import { MapView } from "../components/shared/MapView";
import { SearchFilterBar } from "../components/shared/SearchFilterBar";
import {
  Badge,
  getCategoryTone,
  getDonationStatusTone,
  getRequestStatusTone,
} from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { PageLoader } from "../components/ui/Spinner";
import { ErrorState } from "../components/ui/StateViews";
import { Table, type TableColumn } from "../components/ui/Table";
import { useToast } from "../context/ToastContext";
import type {
  AdminDonationDetail,
  AdminDonationRecord,
  DonationStatus,
  PaginatedResponse,
} from "../types";

export function AdminDonationsSection({
  onRefreshDashboard,
}: {
  onRefreshDashboard?: () => void;
}) {
  const toast = useToast();
  const [data, setData] =
    useState<PaginatedResponse<AdminDonationRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [unallocatedOnly, setUnallocatedOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [detail, setDetail] = useState<AdminDonationDetail | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const loadDonations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminDonations({
        search,
        category,
        status: statusFilter,
        unallocatedOnly,
        page,
        pageSize: 10,
      });
      setData(res);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load donations."));
    } finally {
      setLoading(false);
    }
  }, [search, category, statusFilter, unallocatedOnly, page]);

  useEffect(() => {
    loadDonations();
  }, [loadDonations]);

  const handleInspect = async (donationId: string) => {
    try {
      const res = await getAdminDonationDetail(donationId);
      setDetail(res);
    } catch (err) {
      toast.error("Unable to load donation", extractApiErrorMessage(err));
    }
  };

  const handleStatusOverride = async (
    donation: AdminDonationRecord,
    nextStatus: DonationStatus
  ) => {
    setStatusError(null);
    if (nextStatus === "Available" && donation.remainingQuantity <= 0) {
      const msg =
        "Cannot change an exhausted donation (remaining quantity = 0) to Available.";
      setStatusError(msg);
      toast.error("Invalid Status Transition", msg);
      return;
    }

    try {
      await updateAdminDonationStatus(
        donation.id,
        nextStatus,
        "Admin lifecycle status update"
      );
      toast.success("Donation Status Updated", `Marked as ${nextStatus}.`);
      await loadDonations();
      onRefreshDashboard?.();
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      setStatusError(msg);
      toast.error("Update Failed", msg);
    }
  };

  const columns: TableColumn<AdminDonationRecord>[] = [
    {
      key: "title",
      header: "Donation",
      render: (d) => (
        <div>
          <p className="font-semibold text-slate-900">{d.title}</p>
          <p className="text-xs text-slate-500">
            Donor: {d.donorName} · {d.location}
          </p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (d) => (
        <Badge tone={getCategoryTone(d.category)}>{d.category}</Badge>
      ),
    },
    {
      key: "qty",
      header: "Remaining / Total",
      render: (d) => (
        <span className="font-medium">
          {d.remainingQuantity} / {d.quantity} {d.unit}
        </span>
      ),
    },
    {
      key: "expiry",
      header: "Effective Expiry",
      render: (d) => (
        <div className="text-xs">
          <span
            className={d.isExpired ? "text-rose-600 font-semibold" : "text-slate-600"}
          >
            {new Date(d.effectiveExpiry).toLocaleString()}
          </span>
          {d.isExpired && (
            <span className="block text-[11px] text-rose-600">
              Expired / Past deadline
            </span>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (d) => (
        <div className="space-y-1">
          <Badge tone={getDonationStatusTone(d.status)}>{d.status}</Badge>
          <p className="text-[11px] text-slate-500">
            {d.requestsCount} req · {d.allocationsCount} alloc
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (d) => (
        <div className="inline-flex items-center gap-2">
          <select
            aria-label={`Change status for ${d.title}`}
            value={d.status}
            onChange={(e) =>
              handleStatusOverride(d, e.target.value as DonationStatus)
            }
            className="text-xs border border-slate-300 rounded-lg px-2 py-1 bg-white text-slate-700"
          >
            <option
              value="Available"
              disabled={d.remainingQuantity <= 0 && d.status !== "Available"}
            >
              {d.remainingQuantity <= 0
                ? "Available (Exhausted)"
                : "Available"}
            </option>
            <option value="Reserved">Reserved</option>
            <option value="Picked Up">Picked Up</option>
            <option value="Expired">Expired</option>
          </select>
          <Button
            size="sm"
            variant="outline"
            icon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => handleInspect(d.id)}
          >
            Inspect
          </Button>
        </div>
      ),
    },
  ];

  const mapMarkers = (data?.items || []).map((d) => ({
    id: d.id,
    coordinates: d.coordinates,
    title: d.title,
    subtitle: `${d.remainingQuantity}/${d.quantity} ${d.unit} · ${d.status}`,
    tone: (d.isExpired
      ? "amber"
      : d.status === "Available"
        ? "emerald"
        : "sky") as "emerald" | "sky" | "amber",
  }));

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Donation & Resource Monitoring"
          subtitle="Track surplus quantities, expiry windows, static pickup locations, requests, and allocations."
          action={
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={unallocatedOnly}
                onChange={(e) => {
                  setUnallocatedOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Unallocated only
            </label>
          }
        />

        <SearchFilterBar
          searchQuery={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search by title, donor, or pickup address..."
          categoryFilter={category}
          onCategoryChange={(val) => {
            setCategory(val);
            setPage(1);
          }}
          categoryOptions={[
            { value: "ALL", label: "All Categories" },
            { value: "Food", label: "Food" },
            { value: "Clothes", label: "Clothes" },
            { value: "Essentials", label: "Essentials" },
          ]}
          statusFilter={statusFilter}
          onStatusChange={(val) => {
            setStatusFilter(val);
            setPage(1);
          }}
          statusOptions={[
            { value: "ALL", label: "All Statuses" },
            { value: "Available", label: "Available" },
            { value: "Reserved", label: "Reserved" },
            { value: "Picked Up", label: "Picked Up" },
            { value: "Expired", label: "Expired" },
          ]}
          onReset={() => {
            setSearch("");
            setCategory("ALL");
            setStatusFilter("ALL");
            setUnallocatedOnly(false);
            setPage(1);
          }}
        />
      </Card>

      {data && data.items.length > 0 && (
        <Card>
          <CardHeader
            title="Pickup Locations Map"
            subtitle="Static donation pickup pins across the current page (click a pin to inspect)"
          />
          <MapView
            center={data.items[0].coordinates}
            zoom={12}
            markers={mapMarkers}
            onMarkerClick={handleInspect}
            heightClassName="h-64"
          />
        </Card>
      )}

      {statusError && (
        <div
          role="alert"
          className="border border-rose-200 rounded-xl bg-rose-50/70 px-4 py-3 flex items-center justify-between gap-4 text-sm text-rose-800"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>{statusError}</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setStatusError(null)}
          >
            Dismiss
          </Button>
        </div>
      )}

      {loading && !data ? (
        <PageLoader label="Loading donations..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDonations} />
      ) : (
        data && (
          <>
            <Table
              columns={columns}
              data={data.items}
              rowKey={(d) => d.id}
              emptyTitle="No matching donations"
              emptyDescription="Adjust filters or unallocated toggle to inspect listings."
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

      {/* Donation Detail Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.donation.title || "Donation Details"}
        subtitle={
          detail
            ? `${detail.donation.donorName} · ${detail.donation.location}`
            : undefined
        }
        size="xl"
      >
        {detail && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={getCategoryTone(detail.donation.category)}>
                {detail.donation.category}
              </Badge>
              <Badge tone={getDonationStatusTone(detail.donation.status)}>
                {detail.donation.status}
              </Badge>
              <Badge tone="slate">
                Remaining: {detail.donation.remainingQuantity} /{" "}
                {detail.donation.quantity} {detail.donation.unit}
              </Badge>
            </div>

            <p className="text-slate-600">{detail.donation.description}</p>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-700 shrink-0" />
              Allocation quantities are immutable from the Admin view to
              preserve transaction consistency.
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Incoming Requests ({detail.requests.length})
              </h4>
              {detail.requests.length === 0 ? (
                <p className="text-xs text-slate-500">No requests submitted.</p>
              ) : (
                <div className="space-y-2">
                  {detail.requests.map((r) => (
                    <div
                      key={r.id}
                      className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <span>
                        <strong>{r.receiverName}</strong> requested{" "}
                        {r.requestedQuantity} {r.unit}
                      </span>
                      <Badge tone={getRequestStatusTone(r.status)}>
                        {r.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Allocation History ({detail.allocations.length})
              </h4>
              {detail.allocations.length === 0 ? (
                <p className="text-xs text-slate-500">No allocations yet.</p>
              ) : (
                <div className="space-y-2">
                  {detail.allocations.map((a) => (
                    <div
                      key={a.id}
                      className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <span>
                        <strong>{a.receiverName}</strong> — {a.allocatedQuantity}{" "}
                        {a.unit} ({a.matchScore}% match · {a.distanceKm} km)
                      </span>
                      <Badge tone="emerald">{a.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default AdminDonationsSection;
