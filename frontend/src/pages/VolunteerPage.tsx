import { CheckCircle2, MapPin, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchIncomingRequests, updateRequestStatus } from "../api/donationApi";
import { extractApiErrorMessage } from "../api/client";
import { DashboardLayout } from "../components/layout/DashboardLayout";
import { MapView } from "../components/shared/MapView";
import { Badge, getCategoryTone, getRequestStatusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, StatCard } from "../components/ui/Card";
import { PageLoader } from "../components/ui/Spinner";
import { EmptyState, ErrorState } from "../components/ui/StateViews";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { DonationRequest } from "../types";

export function VolunteerPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingMock, setUsingMock] = useState(false);

  const loadTasks = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchIncomingRequests();
      setRequests(res.data);
      setUsingMock(res.isMock);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, []);

  const handleDispatchUpdate = async (
    req: DonationRequest,
    status: "In Transit" | "Fulfilled"
  ) => {
    try {
      const res = await updateRequestStatus(req.id, status);
      setRequests((prev) => prev.map((r) => (r.id === req.id ? res.data : r)));
      toast.success("Pickup Updated", `${req.donationTitle} → ${status}`);
    } catch (err) {
      toast.error("Update Failed", extractApiErrorMessage(err));
    }
  };

  const approvedOrTransit = requests.filter(
    (r) => r.status === "Approved" || r.status === "In Transit"
  );

  return (
    <DashboardLayout
      sidebarTitle="Volunteer Hub"
      sidebarSubtitle={user?.name || "Community Driver"}
      navItems={[
        {
          id: "dispatch",
          label: "Active Pickups",
          icon: <Truck className="h-4 w-4" />,
          badge: approvedOrTransit.length,
        },
      ]}
      activeNavId="dispatch"
      onSelectNav={() => {}}
      pageTitle="Volunteer Pickup Coordination"
      pageDescription="Coordinate approved donor-to-receiver pickups and mark deliveries fulfilled."
      usingMockData={usingMock}
    >
      {loading ? (
        <PageLoader label="Loading pickup queue..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadTasks} />
      ) : (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-3 gap-4">
            <StatCard
              label="Ready for Pickup"
              value={requests.filter((r) => r.status === "Approved").length}
              icon={<MapPin className="h-5 w-5" />}
              tone="sky"
            />
            <StatCard
              label="In Transit"
              value={requests.filter((r) => r.status === "In Transit").length}
              icon={<Truck className="h-5 w-5" />}
              tone="amber"
            />
            <StatCard
              label="Completed Deliveries"
              value={requests.filter((r) => r.status === "Fulfilled").length}
              icon={<CheckCircle2 className="h-5 w-5" />}
              tone="emerald"
            />
          </div>

          <MapView
            center={{ lat: 12.9716, lng: 77.5946 }}
            zoom={12}
            markers={[
              {
                id: "hub-1",
                coordinates: { lat: 12.9784, lng: 77.6408 },
                title: "Indiranagar Pickup Point",
                subtitle: "Active donor zone",
                tone: "emerald",
              },
              {
                id: "hub-2",
                coordinates: { lat: 12.9352, lng: 77.6245 },
                title: "Koramangala Drop-off Shelter",
                subtitle: "Partner receiver",
                tone: "sky",
              },
            ]}
            heightClassName="h-64"
          />

          <Card>
            <CardHeader
              title="Approved & In-Transit Assignments"
              subtitle="Accept pickups and confirm delivery completion."
            />
            {approvedOrTransit.length === 0 ? (
              <EmptyState
                title="No active pickup assignments"
                description="Approved receiver requests ready for volunteer transport will appear here."
              />
            ) : (
              <div className="space-y-3">
                {approvedOrTransit.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge tone={getCategoryTone(req.donationCategory)}>
                          {req.donationCategory}
                        </Badge>
                        <Badge tone={getRequestStatusTone(req.status)}>
                          {req.status}
                        </Badge>
                      </div>
                      <p className="font-semibold text-slate-900">
                        {req.donationTitle} ({req.allocatedQuantity ?? req.requestedQuantity}{" "}
                        {req.unit})
                      </p>
                      <p className="text-xs text-slate-600">
                        Pickup: {req.pickupLocation} → Deliver to:{" "}
                        <strong>{req.receiverName}</strong>
                      </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      {req.status === "Approved" && (
                        <Button
                          size="sm"
                          onClick={() => handleDispatchUpdate(req, "In Transit")}
                        >
                          Start Pickup
                        </Button>
                      )}
                      {req.status === "In Transit" && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => handleDispatchUpdate(req, "Fulfilled")}
                        >
                          Confirm Delivered
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </DashboardLayout>
  );
}
