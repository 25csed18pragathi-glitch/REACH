import {
  CheckCircle2,
  Clock,
  Compass,
  History,
  MapPin,
  PackageOpen,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { extractApiErrorMessage } from "../api/client";
import {
  createDonationRequest,
  fetchMyRequests,
  fetchNearbyDonations,
  fetchReceiverProfile,
  saveReceiverProfile,
} from "../api/receiverApi";
import { DashboardLayout } from "../components/layout/DashboardLayout";
import type { SidebarNavItem } from "../components/layout/Sidebar";
import { MapView } from "../components/shared/MapView";
import { SearchFilterBar } from "../components/shared/SearchFilterBar";
import {
  Badge,
  getCategoryTone,
  getRequestStatusTone,
} from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, StatCard } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { PageLoader } from "../components/ui/Spinner";
import { EmptyState, ErrorState } from "../components/ui/StateViews";
import { Table, type TableColumn } from "../components/ui/Table";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type {
  Donation,
  DonationCategory,
  DonationRequest,
  ReceiverProfile,
} from "../types";

type ReceiverTab = "nearby" | "requests" | "history" | "profile";

const ALL_CATEGORIES: DonationCategory[] = ["Food", "Clothes", "Essentials"];
const CHART_COLORS = ["#059669", "#0284c7", "#d97706"];

export function ReceiverDashboard() {
  const { user } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<ReceiverTab>("nearby");
  const [profile, setProfile] = useState<ReceiverProfile | null>(null);
  const [nearbyDonations, setNearbyDonations] = useState<Donation[]>([]);
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingMockData, setUsingMockData] = useState(false);

  // Nearby filters
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  // Donation detail + request modal
  const [selectedDonation, setSelectedDonation] = useState<Donation | null>(
    null
  );
  const [requestQty, setRequestQty] = useState("1");
  const [requestNotes, setRequestNotes] = useState("");
  const [requesting, setRequesting] = useState(false);

  // Profile saving
  const [savingProfile, setSavingProfile] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const profRes = await fetchReceiverProfile(user);
      setProfile(profRes.data);

      const [nearbyRes, reqRes] = await Promise.all([
        fetchNearbyDonations(profRes.data),
        fetchMyRequests(user),
      ]);
      setNearbyDonations(nearbyRes.data);
      setRequests(reqRes.data);
      setUsingMockData(profRes.isMock || nearbyRes.isMock || reqRes.isMock);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load receiver workspace."));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const refreshNearby = async (nextProfile: ReceiverProfile) => {
    try {
      const nearbyRes = await fetchNearbyDonations(nextProfile);
      setNearbyDonations(nearbyRes.data);
    } catch (err) {
      toast.error("Search Failed", extractApiErrorMessage(err));
    }
  };

  const handleToggleCategory = (cat: DonationCategory) => {
    if (!profile) return;
    const exists = profile.requiredCategories.includes(cat);
    const nextCategories = exists
      ? profile.requiredCategories.filter((c) => c !== cat)
      : [...profile.requiredCategories, cat];
    setProfile({ ...profile, requiredCategories: nextCategories });
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (profile.requiredCategories.length === 0) {
      toast.error(
        "Select at least one category",
        "Choose Food, Clothes, or Essentials."
      );
      return;
    }

    setSavingProfile(true);
    try {
      const res = await saveReceiverProfile(profile);
      setProfile(res.data);
      await refreshNearby(res.data);
      toast.success(
        "Preferences Saved",
        `Searching within ${res.data.preferredRadiusKm} km.`
      );
    } catch (err) {
      toast.error("Save Failed", extractApiErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const openDonationModal = (donation: Donation) => {
    setSelectedDonation(donation);
    setRequestQty(String(Math.min(10, donation.remainingQuantity)));
    setRequestNotes("");
  };

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDonation) return;
    const qty = Number(requestQty);
    if (
      !Number.isFinite(qty) ||
      qty <= 0 ||
      qty > selectedDonation.remainingQuantity
    ) {
      toast.error(
        "Invalid Quantity",
        `Enter a quantity between 1 and ${selectedDonation.remainingQuantity}.`
      );
      return;
    }

    setRequesting(true);
    try {
      const res = await createDonationRequest(
        {
          donationId: selectedDonation.id,
          requestedQuantity: qty,
          notes: requestNotes.trim() || undefined,
        },
        user
      );
      setRequests((prev) => [res.data, ...prev]);
      toast.success(
        "Request Submitted",
        `Requested ${qty} ${selectedDonation.unit} of ${selectedDonation.title}.`
      );
      setSelectedDonation(null);
      setActiveTab("requests");
    } catch (err) {
      toast.error("Request Failed", extractApiErrorMessage(err));
    } finally {
      setRequesting(false);
    }
  };

  const filteredNearby = useMemo(() => {
    return nearbyDonations.filter((d) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.location.toLowerCase().includes(q) ||
        d.donorName.toLowerCase().includes(q);
      const matchesCat =
        categoryFilter === "ALL" || d.category === categoryFilter;
      return matchesSearch && matchesCat;
    });
  }, [nearbyDonations, searchQuery, categoryFilter]);

  const receivedHistory = useMemo(
    () => requests.filter((r) => r.status === "Fulfilled"),
    [requests]
  );

  const historyChartData = useMemo(() => {
    return ALL_CATEGORIES.map((cat) => ({
      name: cat,
      value: receivedHistory
        .filter((r) => r.donationCategory === cat)
        .reduce(
          (sum, r) => sum + (r.allocatedQuantity ?? r.requestedQuantity),
          0
        ),
    })).filter((entry) => entry.value > 0);
  }, [receivedHistory]);

  const navItems: SidebarNavItem[] = [
    {
      id: "nearby",
      label: "Nearby Donations",
      icon: <Compass className="h-4 w-4" />,
      badge: nearbyDonations.length,
    },
    {
      id: "requests",
      label: "My Requests",
      icon: <Clock className="h-4 w-4" />,
      badge: requests.filter((r) => r.status !== "Fulfilled").length,
    },
    {
      id: "history",
      label: "Received History",
      icon: <History className="h-4 w-4" />,
      badge: receivedHistory.length,
    },
    {
      id: "profile",
      label: "Receiver Profile",
      icon: <UserCheck className="h-4 w-4" />,
    },
  ];

  const requestColumns: TableColumn<DonationRequest>[] = [
    {
      key: "item",
      header: "Resource",
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.donationTitle}</p>
          <p className="text-xs text-slate-500">From {r.donorName}</p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (r) => (
        <Badge tone={getCategoryTone(r.donationCategory)}>
          {r.donationCategory}
        </Badge>
      ),
    },
    {
      key: "qty",
      header: "Quantity",
      render: (r) => (
        <span className="font-medium">
          {r.allocatedQuantity ?? r.requestedQuantity} {r.unit}
        </span>
      ),
    },
    {
      key: "pickup",
      header: "Pickup Location",
      render: (r) => <span className="text-xs text-slate-600">{r.pickupLocation}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <Badge tone={getRequestStatusTone(r.status)}>{r.status}</Badge>
      ),
    },
  ];

  return (
    <DashboardLayout
      sidebarTitle="Receiver Workspace"
      sidebarSubtitle={profile?.organization || user?.name || "Community Shelter"}
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as ReceiverTab)}
      pageTitle="Receiver Dashboard"
      pageDescription="Discover nearby surplus donations within your search radius and track allocations."
      usingMockData={usingMockData}
      headerAction={
        profile && (
          <Button
            variant="outline"
            size="sm"
            icon={<SlidersHorizontal className="h-4 w-4" />}
            onClick={() => setActiveTab("profile")}
          >
            Radius: {profile.preferredRadiusKm} km
          </Button>
        )
      }
    >
      {loading || !profile ? (
        <PageLoader label="Loading receiver dashboard..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDashboard} />
      ) : (
        <>
          {/* Nearby Donations Tab */}
          {activeTab === "nearby" && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-3 gap-4">
                <StatCard
                  label="Nearby Matches"
                  value={filteredNearby.length}
                  helper={`Within ${profile.preferredRadiusKm} km`}
                  icon={<MapPin className="h-5 w-5" />}
                  tone="emerald"
                />
                <StatCard
                  label="Active Requests"
                  value={
                    requests.filter(
                      (r) => r.status === "Pending" || r.status === "Approved"
                    ).length
                  }
                  helper="Pending or ready for pickup"
                  icon={<Clock className="h-5 w-5" />}
                  tone="sky"
                />
                <StatCard
                  label="Received Shipments"
                  value={receivedHistory.length}
                  helper="Completed community handoffs"
                  icon={<CheckCircle2 className="h-5 w-5" />}
                  tone="amber"
                />
              </div>

              {/* Quick Radius & Category Controls */}
              <Card>
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">
                      Search Radius: {profile.preferredRadiusKm} km
                    </p>
                    <input
                      type="range"
                      min={1}
                      max={50}
                      value={profile.preferredRadiusKm}
                      onChange={(e) => {
                        const updated = {
                          ...profile,
                          preferredRadiusKm: Number(e.target.value),
                        };
                        setProfile(updated);
                        refreshNearby(updated);
                      }}
                      className="w-full sm:w-64 accent-emerald-600 cursor-pointer"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-slate-500 mr-1">
                      Required Categories:
                    </span>
                    {ALL_CATEGORIES.map((cat) => {
                      const selected = profile.requiredCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            const nextCategories = selected
                              ? profile.requiredCategories.filter(
                                  (c) => c !== cat
                                )
                              : [...profile.requiredCategories, cat];
                            const updated = {
                              ...profile,
                              requiredCategories: nextCategories,
                            };
                            setProfile(updated);
                            refreshNearby(updated);
                          }}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                            selected
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </Card>

              {/* Map + Search Filter */}
              <MapView
                center={profile.coordinates}
                radiusKm={profile.preferredRadiusKm}
                zoom={12}
                markers={filteredNearby.map((d) => ({
                  id: d.id,
                  coordinates: d.coordinates,
                  title: d.title,
                  subtitle: `${d.remainingQuantity} ${d.unit} · ${
                    d.distanceKm ?? "?"
                  } km away`,
                  tone: "emerald",
                }))}
                onMarkerClick={(markerId) => {
                  const found = filteredNearby.find((d) => d.id === markerId);
                  if (found) openDonationModal(found);
                }}
                heightClassName="h-72"
              />

              <SearchFilterBar
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                categoryFilter={categoryFilter}
                onCategoryChange={setCategoryFilter}
                categoryOptions={[
                  { value: "ALL", label: "All Categories" },
                  { value: "Food", label: "Food" },
                  { value: "Clothes", label: "Clothes" },
                  { value: "Essentials", label: "Essentials" },
                ]}
                onReset={() => {
                  setSearchQuery("");
                  setCategoryFilter("ALL");
                }}
              />

              {filteredNearby.length === 0 ? (
                <EmptyState
                  title="No available donations within your radius"
                  description={`Try expanding your search radius above ${profile.preferredRadiusKm} km or enabling more resource categories.`}
                  icon={<PackageOpen className="h-5 w-5" />}
                />
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {filteredNearby.map((item) => (
                    <Card key={item.id} className="flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone={getCategoryTone(item.category)}>
                            {item.category}
                          </Badge>
                          {item.distanceKm !== undefined && (
                            <span className="text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full">
                              {item.distanceKm} km away
                            </span>
                          )}
                        </div>

                        <h3 className="mt-3 text-lg font-semibold text-slate-900">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Donor: {item.donorName} · {item.condition}
                        </p>
                        <p className="mt-2 text-sm text-slate-600 line-clamp-2">
                          {item.description}
                        </p>

                        <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-700">
                          <span className="font-semibold text-emerald-700">
                            Available: {item.remainingQuantity} {item.unit}
                          </span>
                          <span>·</span>
                          <span>{item.location}</span>
                        </div>
                      </div>

                      <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500">
                          Pickup by{" "}
                          {new Date(item.pickupDeadline).toLocaleString()}
                        </span>
                        <Button
                          size="sm"
                          onClick={() => openDonationModal(item)}
                        >
                          View &amp; Request
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* My Requests Tab */}
          {activeTab === "requests" && (
            <div className="space-y-4">
              <CardHeader
                title="Track Resource Requests"
                subtitle="Monitor donor approvals, allocations, and pickup readiness."
              />
              <Table
                columns={requestColumns}
                data={requests}
                rowKey={(r) => r.id}
                emptyTitle="No requests submitted yet"
                emptyDescription="Browse nearby donations to request full or partial quantities."
              />
            </div>
          )}

          {/* Received Resources & History Tab */}
          {activeTab === "history" && (
            <div className="space-y-6">
              <CardHeader
                title="Received Resources & History"
                subtitle="Verified deliveries and completed distributions."
              />

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8">
                  <Table
                    columns={requestColumns}
                    data={receivedHistory}
                    rowKey={(r) => r.id}
                    emptyTitle="No fulfilled deliveries yet"
                    emptyDescription="Completed pickups and fulfilled requests will appear in your history."
                  />
                </div>
                <Card className="lg:col-span-4">
                  <CardHeader
                    title="Received by Category"
                    subtitle="Total units collected"
                  />
                  {historyChartData.length === 0 ? (
                    <EmptyState
                      title="No chart data yet"
                      description="Once requests are fulfilled, category totals appear here."
                    />
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={historyChartData}
                            dataKey="value"
                            nameKey="name"
                            outerRadius={80}
                            label
                          >
                            {historyChartData.map((_, idx) => (
                              <Cell
                                key={idx}
                                fill={CHART_COLORS[idx % CHART_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}

          {/* Receiver Profile Tab */}
          {activeTab === "profile" && (
            <Card padding="lg">
              <CardHeader
                title="Receiver Profile & Preferences"
                subtitle="Configure your organization location, needed resource categories, and 1–50 km search radius."
              />
              <form onSubmit={handleSaveProfile} className="space-y-6">
                <div className="grid md:grid-cols-2 gap-4">
                  <Input
                    label="Contact Name"
                    required
                    value={profile.name}
                    onChange={(e) =>
                      setProfile({ ...profile, name: e.target.value })
                    }
                  />
                  <Input
                    label="Organization / Shelter Name"
                    required
                    value={profile.organization}
                    onChange={(e) =>
                      setProfile({ ...profile, organization: e.target.value })
                    }
                  />
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <Input
                    label="Phone"
                    required
                    value={profile.phone}
                    onChange={(e) =>
                      setProfile({ ...profile, phone: e.target.value })
                    }
                  />
                  <Input
                    label="Address"
                    required
                    value={profile.address}
                    onChange={(e) =>
                      setProfile({ ...profile, address: e.target.value })
                    }
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Required Resource Categories
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ALL_CATEGORIES.map((cat) => {
                      const active = profile.requiredCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleToggleCategory(cat)}
                          className={`px-4 py-2 rounded-lg text-sm font-medium border cursor-pointer ${
                            active
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-sm font-medium text-slate-700">
                      Preferred Search Radius
                    </label>
                    <span className="text-sm font-bold text-emerald-700">
                      {profile.preferredRadiusKm} km
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={50}
                    value={profile.preferredRadiusKm}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferredRadiusKm: Number(e.target.value),
                      })
                    }
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                  <div className="flex justify-between text-xs text-slate-400 mt-1">
                    <span>1 km</span>
                    <span>25 km</span>
                    <span>50 km</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-600">
                    Click on the map to update your search center (Lat:{" "}
                    {profile.coordinates.lat}, Lng: {profile.coordinates.lng})
                  </p>
                  <MapView
                    center={profile.coordinates}
                    radiusKm={profile.preferredRadiusKm}
                    zoom={12}
                    onSelectLocation={(coords) =>
                      setProfile({ ...profile, coordinates: coords })
                    }
                    heightClassName="h-60"
                  />
                </div>

                <div className="flex justify-end pt-2 border-t border-slate-200">
                  <Button type="submit" loading={savingProfile}>
                    Save Receiver Preferences
                  </Button>
                </div>
              </form>
            </Card>
          )}
        </>
      )}

      {/* Donation Detail & Request Modal */}
      <Modal
        open={Boolean(selectedDonation)}
        onClose={() => setSelectedDonation(null)}
        title={selectedDonation?.title || "Donation Details"}
        subtitle={
          selectedDonation
            ? `${selectedDonation.donorName} · ${selectedDonation.location}`
            : undefined
        }
        size="lg"
      >
        {selectedDonation && (
          <div className="space-y-5">
            {selectedDonation.imageUrl && (
              <img
                src={selectedDonation.imageUrl}
                alt={selectedDonation.title}
                className="w-full h-48 object-cover rounded-xl border border-slate-200"
              />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={getCategoryTone(selectedDonation.category)}>
                {selectedDonation.category}
              </Badge>
              <Badge tone="emerald">
                Available: {selectedDonation.remainingQuantity}{" "}
                {selectedDonation.unit}
              </Badge>
              <Badge tone="slate">{selectedDonation.condition}</Badge>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">
              {selectedDonation.description}
            </p>

            {selectedDonation.foodSafety && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950 space-y-1">
                <p className="font-semibold flex items-center gap-1.5 text-sm">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  Food Safety &amp; Storage
                </p>
                <p>
                  <strong>Storage:</strong>{" "}
                  {selectedDonation.foodSafety.storageType}
                </p>
                {selectedDonation.foodSafety.allergens && (
                  <p>
                    <strong>Allergens:</strong>{" "}
                    {selectedDonation.foodSafety.allergens}
                  </p>
                )}
                {selectedDonation.foodSafety.expiresAt && (
                  <p>
                    <strong>Expires:</strong>{" "}
                    {new Date(
                      selectedDonation.foodSafety.expiresAt
                    ).toLocaleString()}
                  </p>
                )}
              </div>
            )}

            <form
              onSubmit={handleSubmitRequest}
              className="space-y-4 pt-4 border-t border-slate-200"
            >
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <Input
                    label={`Request Quantity (max ${selectedDonation.remainingQuantity} ${selectedDonation.unit})`}
                    type="number"
                    min={1}
                    max={selectedDonation.remainingQuantity}
                    required
                    value={requestQty}
                    onChange={(e) => setRequestQty(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setRequestQty(String(selectedDonation.remainingQuantity))
                  }
                >
                  Request Full Quantity
                </Button>
              </div>

              <Input
                label="Pickup Notes (Optional)"
                placeholder="Expected arrival time, transport type, or contact note"
                value={requestNotes}
                onChange={(e) => setRequestNotes(e.target.value)}
              />

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedDonation(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" loading={requesting}>
                  Submit Resource Request
                </Button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
