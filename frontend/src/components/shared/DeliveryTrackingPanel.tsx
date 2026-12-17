import { MapPin, Navigation, RefreshCw, Truck, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { extractApiErrorMessage } from "../../api/client";
import {
  assignOrClaimDelivery,
  fetchDeliveries,
  getMatchedVolunteersForDonation,
} from "../../api/locationApi";
import { useToast } from "../../context/ToastContext";
import type { AdminDeliveryRecord, MatchedVolunteer } from "../../types";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { Input, Select } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { EmptyState } from "../ui/StateViews";
import { MapView, type MapMarkerItem, type MapRouteLine } from "./MapView";

interface DeliveryTrackingPanelProps {
  role: "donor" | "receiver";
  title?: string;
  subtitle?: string;
}

export function DeliveryTrackingPanel({
  role,
  title = "Delivery & Route Tracking",
  subtitle = "Monitor pickup-to-delivery routes, estimated distance, and live volunteer progress when shared.",
}: DeliveryTrackingPanelProps) {
  const toast = useToast();
  const [deliveries, setDeliveries] = useState<AdminDeliveryRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const [assignTarget, setAssignTarget] = useState<AdminDeliveryRecord | null>(
    null
  );
  const [matchedVolunteers, setMatchedVolunteers] = useState<
    MatchedVolunteer[]
  >([]);
  const [loadingVolunteers, setLoadingVolunteers] = useState(false);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState("");
  const [assignNotes, setAssignNotes] = useState("");
  const [assigning, setAssigning] = useState(false);

  const loadDeliveries = useCallback(async () => {
    try {
      const items = await fetchDeliveries();
      setDeliveries(items);
      setSelectedId((prev) => {
        if (prev && items.some((d) => d.id === prev)) return prev;
        return items[0]?.id || "";
      });
    } catch {
      // Fail gracefully if backend endpoint is unavailable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeliveries();
    const interval = window.setInterval(loadDeliveries, 12000);
    return () => window.clearInterval(interval);
  }, [loadDeliveries]);

  const openAssignModal = async (deliv: AdminDeliveryRecord) => {
    setAssignTarget(deliv);
    setAssignNotes(deliv.deliveryNotes || "");
    setLoadingVolunteers(true);
    setMatchedVolunteers([]);
    setSelectedVolunteerId("");
    try {
      const res = await getMatchedVolunteersForDonation(
        deliv.donationId,
        deliv.receiverId
      );
      setMatchedVolunteers(res.matchedVolunteers);
      setSelectedVolunteerId(res.matchedVolunteers[0]?.id || "");
    } catch (err) {
      toast.error("Volunteer Search Failed", extractApiErrorMessage(err));
    } finally {
      setLoadingVolunteers(false);
    }
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !selectedVolunteerId) return;
    setAssigning(true);
    try {
      const updated = await assignOrClaimDelivery(assignTarget.id, {
        volunteerId: selectedVolunteerId,
        notes: assignNotes.trim() || undefined,
      });
      setDeliveries((prev) =>
        prev.map((d) => (d.id === updated.id ? updated : d))
      );
      setSelectedId(updated.id);
      setAssignTarget(null);
      toast.success(
        "Volunteer Assigned",
        `${updated.assignedVolunteerName} assigned for pickup.`
      );
    } catch (err) {
      toast.error("Assignment Failed", extractApiErrorMessage(err));
    } finally {
      setAssigning(false);
    }
  };

  const selected = deliveries.find((d) => d.id === selectedId) || deliveries[0];

  const getTone = (status: string) => {
    if (status === "Delivered" || status === "Completed") return "emerald";
    if (status === "Failed" || status === "Cancelled") return "rose";
    if (status === "Assigned" || status === "Accepted") return "amber";
    return "sky";
  };

  if (loading && deliveries.length === 0) {
    return null;
  }

  const markers: MapMarkerItem[] = selected
    ? [
        {
          id: "pickup",
          coordinates: selected.pickupCoordinates,
          title: `Pickup: ${selected.donorName}`,
          subtitle: selected.pickupLocation,
          tone: "emerald",
        },
        {
          id: "dropoff",
          coordinates: selected.deliveryCoordinates,
          title: `Drop-off: ${selected.receiverName}`,
          subtitle: `${selected.deliveryLocation} (${selected.distanceKm} km)`,
          tone: "sky",
        },
        ...(selected.liveLocationEnabled && selected.volunteerCoordinates
          ? [
              {
                id: "volunteer-live",
                coordinates: selected.volunteerCoordinates,
                title: `Volunteer: ${selected.assignedVolunteerName || "On Route"}`,
                subtitle: selected.volunteerLocationUpdatedAt
                  ? `Live GPS updated ${new Date(selected.volunteerLocationUpdatedAt).toLocaleTimeString()}`
                  : "Live location active",
                tone: "rose" as const,
              },
            ]
          : []),
      ]
    : [];

  const routes: MapRouteLine[] = selected
    ? [
        {
          id: "main-route",
          from: selected.pickupCoordinates,
          to: selected.deliveryCoordinates,
          color: "#0284c7",
        },
      ]
    : [];

  return (
    <Card className="space-y-4">
      <CardHeader
        title={title}
        subtitle={subtitle}
        action={
          <Button
            size="sm"
            variant="outline"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={loadDeliveries}
          >
            Refresh
          </Button>
        }
      />

      {deliveries.length === 0 ? (
        <EmptyState
          title="No active deliveries to track"
          description="Approved requests and allocated donations will appear here with route & volunteer tracking."
          icon={<Truck className="h-5 w-5" />}
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {deliveries.map((d) => {
              const isSelected = selected?.id === d.id;
              return (
                <div
                  key={d.id}
                  onClick={() => setSelectedId(d.id)}
                  className={`p-3 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                    isSelected
                      ? "border-emerald-500 bg-emerald-50/50"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {d.donationTitle}
                    </span>
                    <Badge tone={getTone(d.deliveryStatus)}>
                      {d.deliveryStatus}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    {d.quantity} {d.unit} · {d.distanceKm} km (~
                    {d.estimatedMinutes ?? 5} min)
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {d.pickupLocation} → {d.deliveryLocation || d.receiverName}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-600">
                      {d.assignedVolunteerName
                        ? `Volunteer: ${d.assignedVolunteerName}`
                        : "Awaiting volunteer"}
                    </span>
                    {d.liveLocationEnabled && (
                      <Badge tone="rose">Live GPS On</Badge>
                    )}
                    {role === "donor" &&
                      d.deliveryStatus !== "Completed" &&
                      d.deliveryStatus !== "Delivered" &&
                      d.deliveryStatus !== "Cancelled" && (
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<UserPlus className="h-3 w-3" />}
                          onClick={(e) => {
                            e.stopPropagation();
                            openAssignModal(d);
                          }}
                        >
                          {d.assignedVolunteerId ? "Reassign" : "Match Volunteer"}
                        </Button>
                      )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-7 space-y-3">
            {selected && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <MapPin className="h-3.5 w-3.5" />
                      Pickup → Drop-off: {selected.distanceKm} km
                    </span>
                    <span className="text-slate-500">
                      Est. {selected.estimatedMinutes ?? 5} mins
                    </span>
                    {selected.liveLocationEnabled &&
                      selected.volunteerCoordinates && (
                        <Badge tone="rose">Volunteer Live Position Shown</Badge>
                      )}
                  </div>
                  {selected.navigationUrl && (
                    <a
                      href={selected.navigationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:text-sky-800"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      OpenStreetMap Route
                    </a>
                  )}
                </div>

                <MapView
                  center={
                    selected.liveLocationEnabled && selected.volunteerCoordinates
                      ? selected.volunteerCoordinates
                      : selected.pickupCoordinates
                  }
                  zoom={12}
                  markers={markers}
                  routes={routes}
                  autoFitBounds
                  heightClassName="h-64"
                />
              </>
            )}
          </div>
        </div>
      )}

      <Modal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title="Match & Assign Nearby Volunteer"
        subtitle={
          assignTarget
            ? `${assignTarget.donationTitle} (${assignTarget.distanceKm} km route)`
            : undefined
        }
      >
        {assignTarget && (
          <form onSubmit={handleAssignSubmit} className="space-y-4">
            {loadingVolunteers ? (
              <p className="text-sm text-slate-500">
                Finding available volunteers within travel range...
              </p>
            ) : matchedVolunteers.length === 0 ? (
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                No available volunteers are currently within travel range of this
                pickup location.
              </p>
            ) : (
              <Select
                label="Ranked Nearby Volunteers (by distance, workload & travel limit)"
                value={selectedVolunteerId}
                onChange={(e) => setSelectedVolunteerId(e.target.value)}
                options={matchedVolunteers.map((v) => ({
                  value: v.id,
                  label: `${v.name} — ${v.distanceToPickupKm} km to pickup · ${v.activeTasksCount} active · Score ${v.suitabilityScore}%`,
                }))}
              />
            )}

            <Input
              label="Pickup Instructions (Optional)"
              placeholder="Gate code, contact person, or container note"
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
                disabled={!selectedVolunteerId}
                loading={assigning}
              >
                Assign Volunteer
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
