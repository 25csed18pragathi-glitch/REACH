import {
  CheckCircle2,
  Compass,
  MapPin,
  Navigation,
  Radio,
  Truck,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { extractApiErrorMessage } from "../api/client";
import {
  assignOrClaimDelivery,
  fetchDeliveries,
  updateDeliveryLifecycleStatus,
  updateLiveLocationSharing,
  updateMyLocation,
} from "../api/locationApi";
import { DashboardLayout } from "../components/layout/DashboardLayout";
import { LocationPicker } from "../components/shared/LocationPicker";
import {
  MapView,
  type MapMarkerItem,
  type MapRouteLine,
} from "../components/shared/MapView";
import { Badge, getCategoryTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, StatCard } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { PageLoader } from "../components/ui/Spinner";
import { EmptyState, ErrorState } from "../components/ui/StateViews";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type {
  AdminDeliveryRecord,
  DeliveryStatus,
  GeoCoordinates,
} from "../types";

type VolunteerTab = "dispatch" | "location";

const FALLBACK_COORDS: GeoCoordinates = { lat: 12.9716, lng: 77.5946 };

export function VolunteerPage() {
  const { user, updateUser } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<VolunteerTab>("dispatch");
  const [deliveries, setDeliveries] = useState<AdminDeliveryRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Volunteer location & travel preferences
  const [myCoords, setMyCoords] = useState<GeoCoordinates>(
    user?.coordinates || FALLBACK_COORDS
  );
  const [myAddress, setMyAddress] = useState(user?.address || "");
  const [volunteerAvailable, setVolunteerAvailable] = useState(
    user?.volunteerAvailable ?? true
  );
  const [maxTravelKm, setMaxTravelKm] = useState(
    String(user?.maxTravelKm ?? 15)
  );
  const [savingLocation, setSavingLocation] = useState(false);

  // Live GPS watch state
  const watchIdRef = useRef<number | null>(null);
  const [sharingDeliveryId, setSharingDeliveryId] = useState<string | null>(
    null
  );
  const [liveGpsStatus, setLiveGpsStatus] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchDeliveries();
      setDeliveries(items);
      setSelectedId((prev) => {
        if (prev && items.some((d) => d.id === prev)) return prev;
        return items[0]?.id || "";
      });
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load pickup queue."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const stopLiveWatch = useCallback(() => {
    if (watchIdRef.current !== null && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setSharingDeliveryId(null);
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const handleToggleLiveLocation = async (deliv: AdminDeliveryRecord) => {
    if (deliv.liveLocationEnabled || sharingDeliveryId === deliv.id) {
      stopLiveWatch();
      try {
        const updated = await updateLiveLocationSharing(deliv.id, {
          liveLocationEnabled: false,
        });
        setDeliveries((prev) =>
          prev.map((d) => (d.id === updated.id ? updated : d))
        );
        setLiveGpsStatus("Live location sharing stopped.");
        toast.info("Live Location Stopped");
      } catch (err) {
        toast.error("Failed to stop sharing", extractApiErrorMessage(err));
      }
      return;
    }

    if (!("geolocation" in navigator)) {
      const msg =
        "Browser GPS is unavailable. Update your manual location in 'My Location & Range' instead.";
      setLiveGpsStatus(msg);
      toast.error("GPS Unavailable", msg);
      return;
    }

    setLiveGpsStatus("Requesting browser GPS permission...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const initialCoords: GeoCoordinates = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        try {
          const updated = await updateLiveLocationSharing(deliv.id, {
            liveLocationEnabled: true,
            coordinates: initialCoords,
          });
          setDeliveries((prev) =>
            prev.map((d) => (d.id === updated.id ? updated : d))
          );
          setSharingDeliveryId(deliv.id);
          setLiveGpsStatus(
            `Sharing live GPS (${initialCoords.lat}, ${initialCoords.lng})`
          );
          toast.success(
            "Live Location Enabled",
            "Receiver can now view your delivery progress."
          );

          watchIdRef.current = navigator.geolocation.watchPosition(
            async (watchPos) => {
              const nextCoords: GeoCoordinates = {
                lat: Number(watchPos.coords.latitude.toFixed(5)),
                lng: Number(watchPos.coords.longitude.toFixed(5)),
              };
              try {
                const pushed = await updateLiveLocationSharing(deliv.id, {
                  liveLocationEnabled: true,
                  coordinates: nextCoords,
                });
                setDeliveries((prev) =>
                  prev.map((d) => (d.id === pushed.id ? pushed : d))
                );
                setLiveGpsStatus(
                  `Live GPS updated at ${new Date().toLocaleTimeString()}`
                );
              } catch {
                // Ignore transient update error
              }
            },
            () => {
              setLiveGpsStatus(
                "GPS watch interrupted. You can update location manually."
              );
            },
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
          );
        } catch (err) {
          toast.error(
            "Live Location Failed",
            extractApiErrorMessage(err)
          );
        }
      },
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "GPS permission denied. Live location was not enabled; use manual map location in 'My Location & Range'."
            : "Unable to acquire GPS signal. Please try again or set your location manually.";
        setLiveGpsStatus(msg);
        toast.error("Location Permission Denied", msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleClaimOrAccept = async (deliv: AdminDeliveryRecord) => {
    try {
      let updated = deliv;
      if (!deliv.assignedVolunteerId) {
        updated = await assignOrClaimDelivery(deliv.id, {});
      }
      if (updated.deliveryStatus === "Assigned") {
        updated = await updateDeliveryLifecycleStatus(deliv.id, "Accepted");
      }
      setDeliveries((prev) =>
        prev.map((d) => (d.id === updated.id ? updated : d))
      );
      setSelectedId(updated.id);
      toast.success("Task Accepted", `${deliv.donationTitle} → Accepted`);
    } catch (err) {
      toast.error("Accept Failed", extractApiErrorMessage(err));
    }
  };

  const handleStatusTransition = async (
    deliv: AdminDeliveryRecord,
    nextStatus: DeliveryStatus
  ) => {
    try {
      if (nextStatus === "Delivered" && sharingDeliveryId === deliv.id) {
        stopLiveWatch();
      }
      const updated = await updateDeliveryLifecycleStatus(deliv.id, nextStatus);
      setDeliveries((prev) =>
        prev.map((d) => (d.id === updated.id ? updated : d))
      );
      toast.success("Delivery Updated", `${deliv.donationTitle} → ${nextStatus}`);
    } catch (err) {
      toast.error("Update Failed", extractApiErrorMessage(err));
    }
  };

  const handleSaveMyLocation = async (e: FormEvent) => {
    e.preventDefault();
    const travel = Number(maxTravelKm);
    if (!Number.isFinite(travel) || travel < 1 || travel > 100) {
      toast.error("Invalid Range", "Max travel distance must be 1–100 km.");
      return;
    }
    setSavingLocation(true);
    try {
      const updatedUser = await updateMyLocation({
        address: myAddress.trim() || undefined,
        coordinates: myCoords,
        volunteerAvailable,
        maxTravelKm: travel,
      });
      updateUser(updatedUser);
      toast.success(
        "Location Saved",
        `Updated coordinates & ${travel} km travel range.`
      );
      await loadTasks();
    } catch (err) {
      toast.error("Save Failed", extractApiErrorMessage(err));
    } finally {
      setSavingLocation(false);
    }
  };

  const activeDeliveries = deliveries.filter(
    (d) =>
      d.deliveryStatus !== "Delivered" &&
      d.deliveryStatus !== "Completed" &&
      d.deliveryStatus !== "Cancelled"
  );
  const completedCount = deliveries.filter(
    (d) =>
      d.deliveryStatus === "Delivered" || d.deliveryStatus === "Completed"
  ).length;
  const inTransitCount = deliveries.filter(
    (d) => d.deliveryStatus === "In Transit" || d.deliveryStatus === "Picked Up"
  ).length;

  const selected =
    deliveries.find((d) => d.id === selectedId) || activeDeliveries[0] || deliveries[0];

  const mapMarkers: MapMarkerItem[] = selected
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
          title: `Delivery: ${selected.receiverName}`,
          subtitle: `${selected.deliveryLocation} (${selected.distanceKm} km)`,
          tone: "sky",
        },
        ...(selected.liveLocationEnabled && selected.volunteerCoordinates
          ? [
              {
                id: "volunteer",
                coordinates: selected.volunteerCoordinates,
                title: "Your Live Position",
                subtitle: "Active GPS sharing",
                tone: "rose" as const,
              },
            ]
          : []),
      ]
    : [];

  const mapRoutes: MapRouteLine[] = selected
    ? [
        {
          id: selected.id,
          from: selected.pickupCoordinates,
          to: selected.deliveryCoordinates,
        },
      ]
    : [];

  const getStatusTone = (status: DeliveryStatus) => {
    if (status === "Delivered" || status === "Completed") return "emerald";
    if (status === "Failed" || status === "Cancelled") return "rose";
    if (status === "Assigned" || status === "Accepted") return "amber";
    return "sky";
  };

  return (
    <DashboardLayout
      sidebarTitle="Volunteer Hub"
      sidebarSubtitle={user?.name || "Community Driver"}
      navItems={[
        {
          id: "dispatch",
          label: "Active Pickups",
          icon: <Truck className="h-4 w-4" />,
          badge: activeDeliveries.length,
        },
        {
          id: "location",
          label: "My Location & Range",
          icon: <Compass className="h-4 w-4" />,
        },
      ]}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as VolunteerTab)}
      pageTitle="Volunteer Pickup & Route Coordination"
      pageDescription="Accept nearby deliveries, navigate via OpenStreetMap, share live delivery progress, and complete handoffs."
    >
      {activeTab === "location" ? (
        <Card padding="lg">
          <CardHeader
            title="Volunteer Location, Availability & Travel Limit"
            subtitle="Set your current or base location (GPS or manual map click) so nearby pickups within your travel range appear."
          />
          <form onSubmit={handleSaveMyLocation} className="space-y-5">
            <div className="grid md:grid-cols-2 gap-4 items-end">
              <Input
                label="Base Neighborhood / Address"
                placeholder="e.g., Indiranagar, Bengaluru"
                value={myAddress}
                onChange={(e) => setMyAddress(e.target.value)}
              />
              <Input
                label="Maximum Travel Distance (km)"
                type="number"
                min={1}
                max={100}
                value={maxTravelKm}
                onChange={(e) => setMaxTravelKm(e.target.value)}
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={volunteerAvailable}
                onChange={(e) => setVolunteerAvailable(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Available for new delivery assignments
            </label>

            <LocationPicker
              label="Select your base/current location on the map or use GPS"
              coordinates={myCoords}
              radiusKm={Number(maxTravelKm) || 15}
              onChange={(coords) => setMyCoords(coords)}
              heightClassName="h-64"
            />

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <Button type="submit" loading={savingLocation}>
                Save Location &amp; Range
              </Button>
            </div>
          </form>
        </Card>
      ) : loading ? (
        <PageLoader label="Loading pickup queue..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadTasks} />
      ) : (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-3 gap-4">
            <StatCard
              label="Available / Assigned"
              value={
                activeDeliveries.filter(
                  (d) =>
                    d.deliveryStatus === "Assigned" ||
                    d.deliveryStatus === "Accepted"
                ).length
              }
              icon={<MapPin className="h-5 w-5" />}
              tone="sky"
            />
            <StatCard
              label="Picked Up / In Transit"
              value={inTransitCount}
              icon={<Truck className="h-5 w-5" />}
              tone="amber"
            />
            <StatCard
              label="Delivered"
              value={completedCount}
              icon={<CheckCircle2 className="h-5 w-5" />}
              tone="emerald"
            />
          </div>

          {liveGpsStatus && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
              {liveGpsStatus}
            </div>
          )}

          {selected ? (
            <Card className="space-y-3">
              <CardHeader
                title={`Route Map: ${selected.donationTitle}`}
                subtitle={`${selected.pickupLocation} → ${selected.deliveryLocation || selected.receiverName} · ${selected.distanceKm} km (~${selected.estimatedMinutes ?? 5} min)`}
                action={
                  selected.navigationUrl && (
                    <a
                      href={selected.navigationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      Navigate (OpenStreetMap)
                    </a>
                  )
                }
              />
              <MapView
                center={
                  selected.liveLocationEnabled && selected.volunteerCoordinates
                    ? selected.volunteerCoordinates
                    : selected.pickupCoordinates
                }
                zoom={12}
                markers={mapMarkers}
                routes={mapRoutes}
                autoFitBounds
                heightClassName="h-64"
              />
            </Card>
          ) : (
            <Card>
              <CardHeader
                title="Volunteer Coverage Area"
                subtitle="Your registered base coordinates and travel range"
              />
              <MapView
                center={myCoords}
                radiusKm={Number(maxTravelKm) || 15}
                zoom={12}
                heightClassName="h-56"
              />
            </Card>
          )}

          <Card>
            <CardHeader
              title="Delivery Assignments & Nearby Pickups"
              subtitle="Accept tasks, share live location with permission, and update delivery status."
            />
            {activeDeliveries.length === 0 ? (
              <EmptyState
                title="No active pickup assignments"
                description="Approved requests and allocated deliveries within your travel range will appear here."
              />
            ) : (
              <div className="space-y-3">
                {activeDeliveries.map((deliv) => {
                  const isMine = deliv.assignedVolunteerId === user?.id;
                  const canLiveShare =
                    isMine &&
                    (deliv.deliveryStatus === "Accepted" ||
                      deliv.deliveryStatus === "Picked Up" ||
                      deliv.deliveryStatus === "In Transit");

                  return (
                    <div
                      key={deliv.id}
                      onClick={() => setSelectedId(deliv.id)}
                      className={`p-4 rounded-xl border transition-colors cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                        selected?.id === deliv.id
                          ? "border-emerald-500 bg-emerald-50/40"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={getCategoryTone(deliv.donationCategory)}>
                            {deliv.donationCategory}
                          </Badge>
                          <Badge tone={getStatusTone(deliv.deliveryStatus)}>
                            {deliv.deliveryStatus}
                          </Badge>
                          <Badge tone="slate">
                            {deliv.distanceKm} km (~
                            {deliv.estimatedMinutes ?? 5} min)
                          </Badge>
                          {deliv.distanceToPickupKm !== undefined && (
                            <Badge tone="sky">
                              {deliv.distanceToPickupKm} km to pickup
                            </Badge>
                          )}
                          {deliv.liveLocationEnabled && (
                            <Badge tone="rose">Live GPS On</Badge>
                          )}
                        </div>

                        <p className="font-semibold text-slate-900">
                          {deliv.donationTitle} ({deliv.quantity} {deliv.unit})
                        </p>
                        <p className="text-xs text-slate-600">
                          Pickup: {deliv.pickupLocation} → Deliver to:{" "}
                          <strong>{deliv.receiverName}</strong> (
                          {deliv.deliveryLocation})
                        </p>
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-2 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {deliv.navigationUrl && (
                          <a
                            href={deliv.navigationUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                            Directions
                          </a>
                        )}

                        {canLiveShare && (
                          <Button
                            size="sm"
                            variant={
                              deliv.liveLocationEnabled ? "danger" : "outline"
                            }
                            icon={<Radio className="h-3.5 w-3.5" />}
                            onClick={() => handleToggleLiveLocation(deliv)}
                          >
                            {deliv.liveLocationEnabled
                              ? "Stop Live GPS"
                              : "Share Live GPS"}
                          </Button>
                        )}

                        {(!deliv.assignedVolunteerId ||
                          (isMine && deliv.deliveryStatus === "Assigned")) && (
                          <Button
                            size="sm"
                            onClick={() => handleClaimOrAccept(deliv)}
                          >
                            Accept Task
                          </Button>
                        )}

                        {isMine && deliv.deliveryStatus === "Accepted" && (
                          <Button
                            size="sm"
                            onClick={() =>
                              handleStatusTransition(deliv, "Picked Up")
                            }
                          >
                            Mark Picked Up
                          </Button>
                        )}

                        {isMine && deliv.deliveryStatus === "Picked Up" && (
                          <Button
                            size="sm"
                            onClick={() =>
                              handleStatusTransition(deliv, "In Transit")
                            }
                          >
                            Start Transit
                          </Button>
                        )}

                        {isMine && deliv.deliveryStatus === "In Transit" && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() =>
                              handleStatusTransition(deliv, "Delivered")
                            }
                          >
                            Confirm Delivered
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}
    </DashboardLayout>
  );
}
