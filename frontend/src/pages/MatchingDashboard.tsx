import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  GitCompareArrows,
  Package,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { extractApiErrorMessage } from "../api/client";
import {
  getAllocationDetails,
  getMatchingHistory,
  getMatchingSummary,
} from "../api/matchingApi";
import { DashboardLayout } from "../components/layout/DashboardLayout";
import { MapView } from "../components/shared/MapView";
import { Badge, getCategoryTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, StatCard } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { PageLoader } from "../components/ui/Spinner";
import { ErrorState } from "../components/ui/StateViews";
import { Table, type TableColumn } from "../components/ui/Table";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { MatchingSummary, ResourceAllocation } from "../types";

export function MatchingDashboard() {
  const { user } = useAuth();
  const toast = useToast();

  const [summary, setSummary] = useState<MatchingSummary | null>(null);
  const [history, setHistory] = useState<ResourceAllocation[]>([]);
  const [selectedAllocation, setSelectedAllocation] =
    useState<ResourceAllocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMatchingData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumData, histData] = await Promise.all([
        getMatchingSummary(),
        getMatchingHistory(),
      ]);
      setSummary(sumData);
      setHistory(histData);
    } catch (err) {
      setError(
        extractApiErrorMessage(err, "Failed to load resource matching dashboard.")
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatchingData();
  }, [loadMatchingData]);

  const handleInspectAllocation = async (allocationId: string) => {
    try {
      const detail = await getAllocationDetails(allocationId);
      setSelectedAllocation(detail);
    } catch (err) {
      toast.error("Unable to load details", extractApiErrorMessage(err));
    }
  };

  const getAllocationTone = (status: ResourceAllocation["status"]) => {
    switch (status) {
      case "Completed":
        return "emerald";
      case "Allocated":
      case "In Transit":
        return "sky";
      case "Cancelled":
        return "rose";
    }
  };

  const historyColumns: TableColumn<ResourceAllocation>[] = [
    {
      key: "donation",
      header: "Resource",
      render: (a) => (
        <div>
          <p className="font-semibold text-slate-900">{a.donationTitle}</p>
          <p className="text-xs text-slate-500">Donor: {a.donorName}</p>
        </div>
      ),
    },
    {
      key: "receiver",
      header: "Matched Receiver",
      render: (a) => (
        <div>
          <p className="font-medium text-slate-900">{a.receiverName}</p>
          <p className="text-xs text-slate-500">{a.approximateLocation}</p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (a) => (
        <Badge tone={getCategoryTone(a.donationCategory)}>
          {a.donationCategory}
        </Badge>
      ),
    },
    {
      key: "quantity",
      header: "Allocated / Requested",
      render: (a) => (
        <span className="font-medium">
          {a.allocatedQuantity} / {a.requestedQuantity} {a.unit}
        </span>
      ),
    },
    {
      key: "score",
      header: "Match Score",
      render: (a) => (
        <Badge tone="emerald">{a.matchScore}%</Badge>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (a) => (
        <Badge tone={getAllocationTone(a.status)}>{a.status}</Badge>
      ),
    },
    {
      key: "actions",
      header: "Details",
      align: "right",
      render: (a) => (
        <Button
          size="sm"
          variant="outline"
          icon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => handleInspectAllocation(a.id)}
        >
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <DashboardLayout
      sidebarTitle="Resource Matching"
      sidebarSubtitle={user?.organization || user?.name || "RM Analytics"}
      navItems={[
        {
          id: "overview",
          label: "Matching Overview",
          icon: <GitCompareArrows className="h-4 w-4" />,
        },
      ]}
      activeNavId="overview"
      onSelectNav={() => {}}
      pageTitle="Resource Matching (RM) Dashboard"
      pageDescription="Live availability statistics, fair allocation analytics, and verified matching history."
      headerAction={
        <Button variant="outline" size="sm" onClick={loadMatchingData}>
          Refresh Metrics
        </Button>
      }
    >
      {loading || !summary ? (
        <PageLoader label="Loading Resource Matching metrics..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadMatchingData} />
      ) : (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <StatCard
              label="Available Resources"
              value={summary.availableDonationsCount}
              helper={`${summary.totalAvailableUnits} units ready`}
              icon={<Package className="h-5 w-5" />}
              tone="emerald"
            />
            <StatCard
              label="Matching Requests"
              value={summary.totalMatchingRequests}
              helper="Total submitted claims"
              icon={<Activity className="h-5 w-5" />}
              tone="sky"
            />
            <StatCard
              label="Successful Allocations"
              value={summary.successfulAllocations}
              helper="Confirmed partial/full matches"
              icon={<CheckCircle2 className="h-5 w-5" />}
              tone="emerald"
            />
            <StatCard
              label="Pending Requests"
              value={summary.pendingRequests}
              helper="Awaiting donor allocation"
              icon={<Clock className="h-5 w-5" />}
              tone="amber"
            />
            <StatCard
              label="Unfulfilled Needs"
              value={summary.unfulfilledRequirementsCount}
              helper={`${summary.unfulfilledRequiredUnits} units still needed`}
              icon={<AlertTriangle className="h-5 w-5" />}
              tone="slate"
            />
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-7">
              <CardHeader
                title="Supply vs. Allocation vs. Unfulfilled Need"
                subtitle="Unit distribution across Food, Clothes, and Essentials"
              />
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.categoryBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="category" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="availableUnits"
                      name="Available"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="allocatedUnits"
                      name="Allocated"
                      fill="#0284c7"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="unfulfilledUnits"
                      name="Unfulfilled Need"
                      fill="#d97706"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader
                title="Beneficiaries & Regional Coverage"
                subtitle="Approximate exchange zones (privacy protected)"
                action={
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                    <Users className="h-3.5 w-3.5" />
                    {summary.totalBeneficiariesReached} supported
                  </span>
                }
              />
              <MapView
                center={{ lat: 12.9716, lng: 77.5946 }}
                zoom={12}
                markers={history.slice(0, 8).map((alloc, index) => ({
                  id: alloc.id,
                  coordinates: {
                    lat: 12.9716 + (index % 3) * 0.01 - 0.01,
                    lng: 77.5946 + (index % 2) * 0.015 - 0.007,
                  },
                  title: alloc.donationTitle,
                  subtitle: `${alloc.allocatedQuantity} ${alloc.unit} → ${alloc.receiverName} (${alloc.distanceKm} km)`,
                  tone: alloc.status === "Completed" ? "emerald" : "sky",
                }))}
                heightClassName="h-64"
              />
            </Card>
          </div>

          <div className="space-y-4">
            <CardHeader
              title="Matching & Allocation History"
              subtitle="Audit trail of matched donations, partial allocations, and match scores."
            />
            <Table
              columns={historyColumns}
              data={history}
              rowKey={(a) => a.id}
              emptyTitle="No matching allocations yet"
              emptyDescription="Allocations made from the Donor or Admin workspace will appear here."
            />
          </div>
        </div>
      )}

      <Modal
        open={Boolean(selectedAllocation)}
        onClose={() => setSelectedAllocation(null)}
        title="Allocation Details"
        subtitle={
          selectedAllocation
            ? `${selectedAllocation.donationTitle} → ${selectedAllocation.receiverName}`
            : undefined
        }
        size="lg"
      >
        {selectedAllocation && (
          <div className="space-y-4 text-sm">
            <div className="grid sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div>
                <span className="text-xs text-slate-500 block">Donor</span>
                <strong className="text-slate-900">
                  {selectedAllocation.donorName}
                </strong>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Receiver</span>
                <strong className="text-slate-900">
                  {selectedAllocation.receiverName}
                </strong>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">
                  Allocated / Requested
                </span>
                <strong className="text-emerald-700">
                  {selectedAllocation.allocatedQuantity} /{" "}
                  {selectedAllocation.requestedQuantity}{" "}
                  {selectedAllocation.unit}
                </strong>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">
                  Distance &amp; Score
                </span>
                <strong className="text-slate-900">
                  {selectedAllocation.distanceKm} km ·{" "}
                  {selectedAllocation.matchScore}% match
                </strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-xs text-slate-500 block">
                  Pickup Location
                </span>
                <strong className="text-slate-900">
                  {selectedAllocation.pickupLocation}
                </strong>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Match Explanation
              </p>
              <ul className="space-y-1.5">
                {selectedAllocation.reasons.map((reason, idx) => (
                  <li
                    key={idx}
                    className="flex items-center gap-2 text-xs text-slate-700 bg-emerald-50/60 border border-emerald-100 rounded-lg px-3 py-2"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    {reason}
                  </li>
                ))}
              </ul>
            </div>

            {selectedAllocation.notes && (
              <p className="text-xs text-slate-600">
                <strong>Notes:</strong> {selectedAllocation.notes}
              </p>
            )}
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
