import {
  Check,
  ClipboardList,
  Edit3,
  GitCompareArrows,
  LayoutDashboard,
  MapPin,
  Package,
  PlusCircle,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { extractApiErrorMessage } from "../api/client";
import {
  createDonation,
  deleteDonation,
  fetchDonorDonations,
  fetchIncomingRequests,
  updateDonation,
  updateDonationStatus,
  updateRequestStatus,
} from "../api/donationApi";
import {
  allocateResource,
  getMatchedReceiversForDonation,
} from "../api/matchingApi";
import { DashboardLayout } from "../components/layout/DashboardLayout";
import type { SidebarNavItem } from "../components/layout/Sidebar";
import { MapView } from "../components/shared/MapView";
import { SearchFilterBar } from "../components/shared/SearchFilterBar";
import {
  Badge,
  getCategoryTone,
  getDonationStatusTone,
  getRequestStatusTone,
} from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, StatCard } from "../components/ui/Card";
import { Input, Select, Textarea } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { PageLoader } from "../components/ui/Spinner";
import { EmptyState, ErrorState } from "../components/ui/StateViews";
import { Table, type TableColumn } from "../components/ui/Table";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type {
  CreateDonationPayload,
  Donation,
  DonationCategory,
  DonationReceiversResponse,
  DonationRequest,
  DonationStatus,
  FoodStorageType,
  GeoCoordinates,
  MatchedReceiver,
} from "../types";

type DonorTab = "overview" | "create" | "donations" | "matching" | "requests";

const DEFAULT_COORDS: GeoCoordinates = { lat: 12.9784, lng: 77.6408 };

const formatDateTimeLocal = (iso?: string) => {
  const date = iso ? new Date(iso) : new Date(Date.now() + 6 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export function DonorDashboard() {
  const { user } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<DonorTab>("overview");
  const [donations, setDonations] = useState<Donation[]>([]);
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingMockData, setUsingMockData] = useState(false);

  // Filters for Posted Donations
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Create / Edit Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DonationCategory>("Food");
  const [quantity, setQuantity] = useState("25");
  const [unit, setUnit] = useState("meals");
  const [condition, setCondition] = useState("Freshly Prepared");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [locationText, setLocationText] = useState(
    user?.address || "Indiranagar, Bengaluru"
  );
  const [coordinates, setCoordinates] = useState<GeoCoordinates>(
    user?.coordinates || DEFAULT_COORDS
  );
  const [pickupDeadline, setPickupDeadline] = useState(formatDateTimeLocal());

  // Food safety & storage details
  const [storageType, setStorageType] = useState<FoodStorageType>("Refrigerated");
  const [preparedAt, setPreparedAt] = useState(
    formatDateTimeLocal(new Date(Date.now() - 3600 * 1000).toISOString())
  );
  const [expiresAt, setExpiresAt] = useState(
    formatDateTimeLocal(new Date(Date.now() + 8 * 3600 * 1000).toISOString())
  );
  const [allergens, setAllergens] = useState("");
  const [hygieneConfirmed, setHygieneConfirmed] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Donation | null>(null);

  // Resource Matching state
  const [selectedMatchDonationId, setSelectedMatchDonationId] =
    useState<string>("");
  const [matchedReceiversData, setMatchedReceiversData] =
    useState<DonationReceiversResponse | null>(null);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [allocateTarget, setAllocateTarget] = useState<MatchedReceiver | null>(
    null
  );
  const [allocateQty, setAllocateQty] = useState("1");
  const [allocateNotes, setAllocateNotes] = useState("");
  const [allocating, setAllocating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [donRes, reqRes] = await Promise.all([
        fetchDonorDonations(),
        fetchIncomingRequests(),
      ]);
      setDonations(donRes.data);
      setRequests(reqRes.data);
      setUsingMockData(donRes.isMock || reqRes.isMock);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load donor dashboard."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadMatchesForDonation = useCallback(async (donationId: string) => {
    if (!donationId) {
      setMatchedReceiversData(null);
      return;
    }
    setLoadingMatches(true);
    setMatchError(null);
    try {
      const res = await getMatchedReceiversForDonation(donationId);
      setMatchedReceiversData(res);
    } catch (err) {
      setMatchError(
        extractApiErrorMessage(err, "Failed to find suitable receivers.")
      );
    } finally {
      setLoadingMatches(false);
    }
  }, []);

  useEffect(() => {
    const available = donations.filter(
      (d) => d.status === "Available" && d.remainingQuantity > 0
    );
    if (
      activeTab === "matching" &&
      available.length > 0 &&
      !selectedMatchDonationId
    ) {
      const firstId = available[0].id;
      setSelectedMatchDonationId(firstId);
      loadMatchesForDonation(firstId);
    }
  }, [activeTab, donations, selectedMatchDonationId, loadMatchesForDonation]);

  const openAllocateModal = (receiver: MatchedReceiver) => {
    if (!matchedReceiversData) return;
    const defaultQty = Math.max(
      1,
      Math.min(
        receiver.requestedQuantity ?? receiver.requiredQuantity,
        matchedReceiversData.remainingQuantity
      )
    );
    setAllocateTarget(receiver);
    setAllocateQty(String(defaultQty));
    setAllocateNotes("");
  };

  const handleConfirmAllocation = async (e: FormEvent) => {
    e.preventDefault();
    if (!allocateTarget || !matchedReceiversData) return;
    const qty = Number(allocateQty);
    if (
      !Number.isFinite(qty) ||
      qty <= 0 ||
      qty > matchedReceiversData.remainingQuantity
    ) {
      toast.error(
        "Invalid Allocation Quantity",
        `Enter a quantity between 1 and ${matchedReceiversData.remainingQuantity}.`
      );
      return;
    }

    setAllocating(true);
    try {
      const alloc = await allocateResource({
        donationId: matchedReceiversData.donationId,
        receiverId: allocateTarget.receiverId,
        allocatedQuantity: qty,
        requestId: allocateTarget.existingRequestId,
        requirementId: allocateTarget.requirementId,
        idempotencyKey: `ui-${matchedReceiversData.donationId}-${allocateTarget.receiverId}-${Date.now()}`,
        notes: allocateNotes.trim() || undefined,
      });
      toast.success(
        "Resource Allocated",
        `Allocated ${alloc.allocatedQuantity} ${alloc.unit} to ${alloc.receiverName}.`
      );
      setAllocateTarget(null);
      await loadData();
      await loadMatchesForDonation(matchedReceiversData.donationId);
    } catch (err) {
      toast.error("Allocation Failed", extractApiErrorMessage(err));
    } finally {
      setAllocating(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setCategory("Food");
    setQuantity("25");
    setUnit("meals");
    setCondition("Freshly Prepared");
    setDescription("");
    setImageUrl("");
    setLocationText(user?.address || "Indiranagar, Bengaluru");
    setCoordinates(user?.coordinates || DEFAULT_COORDS);
    setPickupDeadline(formatDateTimeLocal());
    setStorageType("Refrigerated");
    setPreparedAt(
      formatDateTimeLocal(new Date(Date.now() - 3600 * 1000).toISOString())
    );
    setExpiresAt(
      formatDateTimeLocal(new Date(Date.now() + 8 * 3600 * 1000).toISOString())
    );
    setAllergens("");
    setHygieneConfirmed(false);
    setFormErrors({});
  };

  const startEdit = (item: Donation) => {
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setCondition(item.condition);
    setDescription(item.description);
    setImageUrl(item.imageUrl || "");
    setLocationText(item.location);
    setCoordinates(item.coordinates);
    setPickupDeadline(formatDateTimeLocal(item.pickupDeadline));
    if (item.foodSafety) {
      setStorageType(item.foodSafety.storageType);
      setPreparedAt(formatDateTimeLocal(item.foodSafety.preparedAt));
      setExpiresAt(formatDateTimeLocal(item.foodSafety.expiresAt));
      setAllergens(item.foodSafety.allergens || "");
      setHygieneConfirmed(item.foodSafety.hygieneConfirmed);
    }
    setFormErrors({});
    setActiveTab("create");
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image too large", "Please select an image under 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const validateDonationForm = (): boolean => {
    const next: Record<string, string> = {};
    if (title.trim().length < 3) next.title = "Enter a descriptive title.";
    const parsedQty = Number(quantity);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      next.quantity = "Quantity must be greater than 0.";
    }
    if (!unit.trim()) next.unit = "Specify a unit (e.g., meals, kg, pieces).";
    if (description.trim().length < 10) {
      next.description = "Add at least 10 characters describing the items.";
    }
    if (!locationText.trim()) next.location = "Pickup location is required.";
    if (!pickupDeadline) next.pickupDeadline = "Pickup deadline is required.";

    if (category === "Food" && !hygieneConfirmed) {
      next.hygiene =
        "Please confirm food safety and proper storage conditions.";
    }

    setFormErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSaveDonation = async (e: FormEvent) => {
    e.preventDefault();
    if (!validateDonationForm()) return;

    const payload: CreateDonationPayload = {
      title: title.trim(),
      category,
      quantity: Number(quantity),
      unit: unit.trim(),
      condition: condition.trim(),
      description: description.trim(),
      imageUrl: imageUrl.trim() || undefined,
      location: locationText.trim(),
      coordinates,
      pickupDeadline: new Date(pickupDeadline).toISOString(),
      foodSafety:
        category === "Food"
          ? {
              storageType,
              preparedAt: preparedAt
                ? new Date(preparedAt).toISOString()
                : undefined,
              expiresAt: expiresAt
                ? new Date(expiresAt).toISOString()
                : undefined,
              allergens: allergens.trim() || undefined,
              hygieneConfirmed,
            }
          : undefined,
    };

    setSaving(true);
    try {
      if (editingId) {
        const res = await updateDonation(editingId, payload);
        setDonations((prev) =>
          prev.map((d) => (d.id === editingId ? res.data : d))
        );
        toast.success("Donation Updated", `${res.data.title} has been updated.`);
      } else {
        const res = await createDonation(payload, user);
        setDonations((prev) => [res.data, ...prev]);
        toast.success("Donation Posted", `${res.data.title} is now live.`);
      }
      resetForm();
      setActiveTab("donations");
    } catch (err) {
      toast.error("Save Failed", extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, nextStatus: DonationStatus) => {
    try {
      const res = await updateDonationStatus(id, nextStatus);
      setDonations((prev) => prev.map((d) => (d.id === id ? res.data : d)));
      toast.success("Status Updated", `Marked as ${nextStatus}.`);
    } catch (err) {
      toast.error("Update Failed", extractApiErrorMessage(err));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDonation(deleteTarget.id);
      setDonations((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      toast.success("Donation Removed", `${deleteTarget.title} was deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error("Delete Failed", extractApiErrorMessage(err));
    }
  };

  const handleRequestAction = async (
    req: DonationRequest,
    nextStatus: "Approved" | "Fulfilled" | "Rejected"
  ) => {
    try {
      const res = await updateRequestStatus(req.id, nextStatus);
      setRequests((prev) => prev.map((r) => (r.id === req.id ? res.data : r)));
      // Reload donations so remaining quantities stay synchronized
      const donRes = await fetchDonorDonations();
      setDonations(donRes.data);
      toast.success(
        `Request ${nextStatus}`,
        `${req.receiverName} (${req.requestedQuantity} ${req.unit})`
      );
    } catch (err) {
      toast.error("Action Failed", extractApiErrorMessage(err));
    }
  };

  const filteredDonations = useMemo(() => {
    return donations.filter((item) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q);
      const matchesCategory =
        categoryFilter === "ALL" || item.category === categoryFilter;
      const matchesStatus =
        statusFilter === "ALL" || item.status === statusFilter;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [donations, searchQuery, categoryFilter, statusFilter]);

  const categoryChartData = useMemo(() => {
    const categories: DonationCategory[] = ["Food", "Clothes", "Essentials"];
    return categories.map((cat) => {
      const items = donations.filter((d) => d.category === cat);
      return {
        category: cat,
        posted: items.length,
        totalUnits: items.reduce((sum, d) => sum + d.quantity, 0),
      };
    });
  }, [donations]);

  const pendingRequestsCount = requests.filter(
    (r) => r.status === "Pending"
  ).length;

  const navItems: SidebarNavItem[] = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: "create",
      label: editingId ? "Edit Donation" : "Create Donation",
      icon: <PlusCircle className="h-4 w-4" />,
    },
    {
      id: "donations",
      label: "Posted Donations",
      icon: <Package className="h-4 w-4" />,
      badge: donations.length,
    },
    {
      id: "matching",
      label: "Matched Receivers",
      icon: <GitCompareArrows className="h-4 w-4" />,
    },
    {
      id: "requests",
      label: "Receiver Requests",
      icon: <ClipboardList className="h-4 w-4" />,
      badge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
    },
  ];

  const requestColumns: TableColumn<DonationRequest>[] = [
    {
      key: "receiver",
      header: "Receiver",
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.receiverName}</p>
          {r.notes && <p className="text-xs text-slate-500 mt-0.5">{r.notes}</p>}
        </div>
      ),
    },
    {
      key: "donation",
      header: "Donation",
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.donationTitle}</p>
          <Badge tone={getCategoryTone(r.donationCategory)} className="mt-1">
            {r.donationCategory}
          </Badge>
        </div>
      ),
    },
    {
      key: "quantity",
      header: "Requested / Allocated",
      render: (r) => (
        <span className="font-medium">
          {r.requestedQuantity} {r.unit}
          {r.allocatedQuantity !== undefined && (
            <span className="block text-xs text-emerald-700">
              Allocated: {r.allocatedQuantity} {r.unit}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <Badge tone={getRequestStatusTone(r.status)}>{r.status}</Badge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          {r.status === "Pending" && (
            <>
              <Button
                size="sm"
                variant="primary"
                icon={<Check className="h-3.5 w-3.5" />}
                onClick={() => handleRequestAction(r, "Approved")}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={<X className="h-3.5 w-3.5" />}
                onClick={() => handleRequestAction(r, "Rejected")}
              >
                Decline
              </Button>
            </>
          )}
          {r.status === "Approved" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => handleRequestAction(r, "Fulfilled")}
            >
              Mark Fulfilled
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      sidebarTitle="Donor Workspace"
      sidebarSubtitle={user?.organization || user?.name || "Community Donor"}
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as DonorTab)}
      pageTitle="Donor Dashboard"
      pageDescription="Post surplus food, clothes, or essentials and coordinate receiver allocations."
      usingMockData={usingMockData}
      headerAction={
        activeTab !== "create" && (
          <Button
            icon={<PlusCircle className="h-4 w-4" />}
            onClick={() => {
              resetForm();
              setActiveTab("create");
            }}
          >
            New Donation
          </Button>
        )
      }
    >
      {loading ? (
        <PageLoader label="Loading donor workspace..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : (
        <>
          {/* Overview Tab */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <StatCard
                  label="Total Donations"
                  value={donations.length}
                  helper="All posted surplus listings"
                  icon={<Package className="h-5 w-5" />}
                  tone="emerald"
                />
                <StatCard
                  label="Active Available"
                  value={
                    donations.filter((d) => d.status === "Available").length
                  }
                  helper="Ready for receiver claims"
                  icon={<Check className="h-5 w-5" />}
                  tone="sky"
                />
                <StatCard
                  label="Pending Requests"
                  value={pendingRequestsCount}
                  helper="Awaiting your approval"
                  icon={<ClipboardList className="h-5 w-5" />}
                  tone="amber"
                />
                <StatCard
                  label="Completed Handoffs"
                  value={
                    donations.filter((d) => d.status === "Picked Up").length
                  }
                  helper="Successfully delivered"
                  icon={<ShieldCheck className="h-5 w-5" />}
                  tone="slate"
                />
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <Card className="lg:col-span-7">
                  <CardHeader
                    title="Donations by Category"
                    subtitle="Listings posted and total quantities shared"
                  />
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categoryChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="category" stroke="#64748b" fontSize={12} />
                        <YAxis stroke="#64748b" fontSize={12} />
                        <Tooltip />
                        <Bar
                          dataKey="totalUnits"
                          name="Total Quantity"
                          fill="#059669"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="posted"
                          name="Listings"
                          fill="#0284c7"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card className="lg:col-span-5">
                  <CardHeader
                    title="Recent Receiver Requests"
                    action={
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab("requests")}
                      >
                        View all
                      </Button>
                    }
                  />
                  {requests.length === 0 ? (
                    <EmptyState
                      title="No receiver requests yet"
                      description="Requests from local NGOs and shelters will appear here."
                    />
                  ) : (
                    <div className="space-y-3">
                      {requests.slice(0, 4).map((req) => (
                        <div
                          key={req.id}
                          className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {req.receiverName}
                            </p>
                            <p className="text-xs text-slate-600 truncate">
                              {req.requestedQuantity} {req.unit} —{" "}
                              {req.donationTitle}
                            </p>
                          </div>
                          <Badge tone={getRequestStatusTone(req.status)}>
                            {req.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}

          {/* Create / Edit Donation Tab */}
          {activeTab === "create" && (
            <Card padding="lg">
              <CardHeader
                title={editingId ? "Edit Donation Listing" : "Post a New Donation"}
                subtitle="Provide accurate quantities, pickup timing, and food safety details."
                action={
                  editingId && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        resetForm();
                        setActiveTab("donations");
                      }}
                    >
                      Cancel Edit
                    </Button>
                  )
                }
              />

              <form onSubmit={handleSaveDonation} className="space-y-6">
                <div className="grid md:grid-cols-2 gap-4">
                  <Input
                    label="Donation Title"
                    required
                    placeholder="e.g., Fresh Vegetable Pulao & Dal"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    error={formErrors.title}
                  />
                  <Select
                    label="Category"
                    required
                    value={category}
                    onChange={(e) => {
                      const nextCat = e.target.value as DonationCategory;
                      setCategory(nextCat);
                      if (nextCat === "Food") {
                        setUnit("meals");
                        setCondition("Freshly Prepared");
                      } else if (nextCat === "Clothes") {
                        setUnit("pieces");
                        setCondition("Gently Used & Clean");
                      } else {
                        setUnit("kits");
                        setCondition("Brand New / Sealed");
                      }
                    }}
                    options={[
                      { value: "Food", label: "Food" },
                      { value: "Clothes", label: "Clothes" },
                      { value: "Essentials", label: "Essentials" },
                    ]}
                  />
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <Input
                    label="Quantity"
                    type="number"
                    min="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    error={formErrors.quantity}
                  />
                  <Input
                    label="Unit"
                    required
                    placeholder="meals, kg, pieces, kits"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    error={formErrors.unit}
                  />
                  <Input
                    label="Condition"
                    required
                    placeholder="Fresh / Gently Used / Sealed"
                    value={condition}
                    onChange={(e) => setCondition(e.target.value)}
                  />
                </div>

                <Textarea
                  label="Description"
                  rows={3}
                  required
                  placeholder="Describe packaging, portion sizes, or special pickup instructions..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  error={formErrors.description}
                />

                {/* Image URL or Upload */}
                <div className="grid md:grid-cols-2 gap-4 items-end">
                  <Input
                    label="Image URL (Optional)"
                    placeholder="https://..."
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                  />
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-slate-700">
                      Or Upload Image
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="block w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-white file:text-slate-700 hover:file:bg-slate-50 cursor-pointer"
                    />
                  </div>
                </div>

                {imageUrl && (
                  <div className="flex items-center gap-4">
                    <img
                      src={imageUrl}
                      alt="Donation preview"
                      className="h-20 w-28 object-cover rounded-lg border border-slate-200"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setImageUrl("")}
                    >
                      Remove image
                    </Button>
                  </div>
                )}

                {/* Location & Pickup Deadline */}
                <div className="grid md:grid-cols-2 gap-4">
                  <Input
                    label="Pickup Address"
                    required
                    placeholder="Street, neighborhood, city"
                    value={locationText}
                    onChange={(e) => setLocationText(e.target.value)}
                    error={formErrors.location}
                  />
                  <Input
                    label="Pickup Deadline"
                    type="datetime-local"
                    required
                    value={pickupDeadline}
                    onChange={(e) => setPickupDeadline(e.target.value)}
                    error={formErrors.pickupDeadline}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-medium flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                      Click on the map to adjust pickup pin
                    </span>
                    <span>
                      Lat: {coordinates.lat}, Lng: {coordinates.lng}
                    </span>
                  </div>
                  <MapView
                    center={coordinates}
                    zoom={13}
                    markers={[
                      {
                        id: "pickup-pin",
                        coordinates,
                        title: title || "Pickup Location",
                        subtitle: locationText,
                        tone: "emerald",
                      },
                    ]}
                    onSelectLocation={(coords) => setCoordinates(coords)}
                    heightClassName="h-60"
                  />
                </div>

                {/* Food Safety & Storage Details */}
                {category === "Food" && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-4">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-5 w-5 text-emerald-700" />
                      <h3 className="text-sm font-semibold text-emerald-950">
                        Food Safety &amp; Storage Details
                      </h3>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-4">
                      <Select
                        label="Storage Type"
                        value={storageType}
                        onChange={(e) =>
                          setStorageType(e.target.value as FoodStorageType)
                        }
                        options={[
                          { value: "Ambient", label: "Ambient / Room Temp" },
                          { value: "Refrigerated", label: "Refrigerated (0–5°C)" },
                          { value: "Frozen", label: "Frozen (-18°C)" },
                        ]}
                      />
                      <Input
                        label="Prepared At"
                        type="datetime-local"
                        value={preparedAt}
                        onChange={(e) => setPreparedAt(e.target.value)}
                      />
                      <Input
                        label="Best Before / Expiry"
                        type="datetime-local"
                        value={expiresAt}
                        onChange={(e) => setExpiresAt(e.target.value)}
                      />
                    </div>

                    <Input
                      label="Allergens & Dietary Notes"
                      placeholder="e.g., Contains dairy, gluten-free, vegetarian"
                      value={allergens}
                      onChange={(e) => setAllergens(e.target.value)}
                    />

                    <div>
                      <label className="inline-flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hygieneConfirmed}
                          onChange={(e) => setHygieneConfirmed(e.target.checked)}
                          className="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>
                          I confirm this food was handled hygienically, stored
                          at the indicated temperature, and is safe for
                          consumption until the stated expiry time.
                        </span>
                      </label>
                      {formErrors.hygiene && (
                        <p className="text-xs text-rose-600 mt-1">
                          {formErrors.hygiene}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      resetForm();
                      setActiveTab("donations");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" loading={saving}>
                    {editingId ? "Save Changes" : "Publish Donation"}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Posted Donations Tab */}
          {activeTab === "donations" && (
            <div className="space-y-4">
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
                statusFilter={statusFilter}
                onStatusChange={setStatusFilter}
                statusOptions={[
                  { value: "ALL", label: "All Statuses" },
                  { value: "Available", label: "Available" },
                  { value: "Reserved", label: "Reserved" },
                  { value: "Picked Up", label: "Picked Up" },
                  { value: "Expired", label: "Expired" },
                ]}
                onReset={() => {
                  setSearchQuery("");
                  setCategoryFilter("ALL");
                  setStatusFilter("ALL");
                }}
              />

              {filteredDonations.length === 0 ? (
                <EmptyState
                  title="No matching donations"
                  description="Post a surplus donation or adjust your active search filters."
                  action={
                    <Button
                      size="sm"
                      onClick={() => {
                        resetForm();
                        setActiveTab("create");
                      }}
                    >
                      Create Donation
                    </Button>
                  }
                />
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {filteredDonations.map((item) => (
                    <Card key={item.id} className="flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={getCategoryTone(item.category)}>
                              {item.category}
                            </Badge>
                            <Badge tone={getDonationStatusTone(item.status)}>
                              {item.status}
                            </Badge>
                          </div>
                          <span className="text-xs text-slate-500">
                            Deadline:{" "}
                            {new Date(item.pickupDeadline).toLocaleString()}
                          </span>
                        </div>

                        <h3 className="mt-3 text-lg font-semibold text-slate-900">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-sm text-slate-600 line-clamp-2">
                          {item.description}
                        </p>

                        <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 rounded-lg p-3 border border-slate-100">
                          <div>
                            <span className="text-slate-400 block">
                              Remaining / Total
                            </span>
                            <strong className="text-slate-900">
                              {item.remainingQuantity} / {item.quantity}{" "}
                              {item.unit}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block">
                              Condition
                            </span>
                            <strong className="text-slate-900">
                              {item.condition}
                            </strong>
                          </div>
                          <div className="col-span-2">
                            <span className="text-slate-400 block">
                              Pickup Location
                            </span>
                            <strong className="text-slate-900">
                              {item.location}
                            </strong>
                          </div>
                          {item.foodSafety && (
                            <div className="col-span-2 text-emerald-700 font-medium">
                              Storage: {item.foodSafety.storageType}
                              {item.foodSafety.allergens
                                ? ` · Allergens: ${item.foodSafety.allergens}`
                                : ""}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label={`Update status for ${item.title}`}
                          value={item.status}
                          onChange={(e) =>
                            handleStatusChange(
                              item.id,
                              e.target.value as DonationStatus
                            )
                          }
                          className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
                        >
                          <option value="Available">Available</option>
                          <option value="Reserved">Reserved</option>
                          <option value="Picked Up">Picked Up</option>
                          <option value="Expired">Expired</option>
                        </select>

                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<Edit3 className="h-3.5 w-3.5" />}
                            onClick={() => startEdit(item)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => setDeleteTarget(item)}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Matched Receivers & Partial Allocation Tab */}
          {activeTab === "matching" && (
            <div className="space-y-6">
              <Card>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="flex-1 max-w-md">
                    <Select
                      label="Select Available Donation to Match"
                      value={selectedMatchDonationId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedMatchDonationId(id);
                        loadMatchesForDonation(id);
                      }}
                      options={[
                        ...donations
                          .filter(
                            (d) =>
                              d.status === "Available" &&
                              d.remainingQuantity > 0
                          )
                          .map((d) => ({
                            value: d.id,
                            label: `${d.title} (${d.remainingQuantity} ${d.unit} left)`,
                          })),
                      ]}
                    />
                  </div>
                  {selectedMatchDonationId && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        loadMatchesForDonation(selectedMatchDonationId)
                      }
                    >
                      Refresh Matches
                    </Button>
                  )}
                </div>
              </Card>

              {donations.filter(
                (d) => d.status === "Available" && d.remainingQuantity > 0
              ).length === 0 ? (
                <EmptyState
                  title="No available donations to match"
                  description="Post an available donation with remaining quantity to view matched receivers."
                />
              ) : loadingMatches ? (
                <PageLoader label="Finding best receiver matches..." />
              ) : matchError ? (
                <ErrorState
                  message={matchError}
                  onRetry={() =>
                    loadMatchesForDonation(selectedMatchDonationId)
                  }
                />
              ) : matchedReceiversData &&
                matchedReceiversData.matchedReceivers.length === 0 ? (
                <EmptyState
                  title="No eligible receivers within range"
                  description="No receivers currently match this donation's category, pickup deadline, and radius."
                />
              ) : (
                matchedReceiversData && (
                  <div className="grid md:grid-cols-2 gap-4">
                    {matchedReceiversData.matchedReceivers.map((m) => (
                      <Card
                        key={m.receiverId}
                        className="flex flex-col justify-between border-emerald-200/70"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge tone="emerald">
                                Match: {m.matchScore}%
                              </Badge>
                              <Badge
                                tone={
                                  m.urgency === "Critical" ||
                                  m.urgency === "High"
                                    ? "amber"
                                    : "slate"
                                }
                              >
                                {m.urgency} Urgency
                              </Badge>
                            </div>
                            <span className="text-xs font-semibold text-sky-700">
                              {m.distanceKm} km away
                            </span>
                          </div>

                          <h3 className="mt-3 text-lg font-semibold text-slate-900">
                            {m.organization}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Contact: {m.receiverName} · Zone:{" "}
                            {m.approximateLocation}
                          </p>

                          <div className="mt-3 grid grid-cols-2 gap-2 text-xs bg-slate-50 border border-slate-100 rounded-lg p-3">
                            <div>
                              <span className="text-slate-400 block">
                                Required / Requested
                              </span>
                              <strong className="text-slate-900">
                                {m.requestedQuantity ?? m.requiredQuantity}{" "}
                                {matchedReceiversData.unit}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">
                                Beneficiaries
                              </span>
                              <strong className="text-slate-900">
                                {m.beneficiariesCount} people
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">
                                Request Status
                              </span>
                              <strong className="text-slate-900">
                                {m.existingRequestStatus || "Matched Need"}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">
                                Allocated Qty
                              </span>
                              <strong className="text-emerald-700">
                                {m.allocatedQuantity ?? 0}{" "}
                                {matchedReceiversData.unit}
                              </strong>
                            </div>
                          </div>

                          <ul className="mt-3 space-y-1">
                            {m.reasons.slice(0, 3).map((reason, idx) => (
                              <li
                                key={idx}
                                className="text-xs text-slate-600 flex items-start gap-1.5"
                              >
                                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                <span>{reason}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
                          {m.existingRequestId &&
                            m.existingRequestStatus === "Pending" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const reqObj = requests.find(
                                    (r) => r.id === m.existingRequestId
                                  );
                                  if (reqObj) {
                                    handleRequestAction(reqObj, "Rejected");
                                  }
                                }}
                              >
                                Reject
                              </Button>
                            )}
                          <Button
                            size="sm"
                            disabled={
                              matchedReceiversData.remainingQuantity <= 0 ||
                              Boolean(
                                m.existingRequestStatus &&
                                  ["Approved", "In Transit", "Fulfilled"].includes(
                                    m.existingRequestStatus
                                  )
                              )
                            }
                            onClick={() => openAllocateModal(m)}
                          >
                            Allocate Resource
                          </Button>
                        </div>
                      </Card>
                    ))}
                  </div>
                )
              )}
            </div>
          )}

          {/* Receiver Requests & Allocation Tab */}
          {activeTab === "requests" && (
            <div className="space-y-4">
              <CardHeader
                title="Receiver Requests & Allocations"
                subtitle="Review incoming resource claims, approve allocations, and confirm pickups."
              />
              <Table
                columns={requestColumns}
                data={requests}
                rowKey={(r) => r.id}
                emptyTitle="No incoming requests"
                emptyDescription="When receivers claim full or partial quantities of your donations, their requests appear here."
              />
            </div>
          )}
        </>
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete donation listing?"
        subtitle="This action removes the listing from active discovery."
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete{" "}
          <strong className="text-slate-900">{deleteTarget?.title}</strong>?
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleConfirmDelete}>
            Delete Listing
          </Button>
        </div>
      </Modal>

      {/* Partial / Full Allocation Modal */}
      <Modal
        open={Boolean(allocateTarget && matchedReceiversData)}
        onClose={() => setAllocateTarget(null)}
        title="Allocate Resources"
        subtitle={
          allocateTarget && matchedReceiversData
            ? `${matchedReceiversData.donationTitle} → ${allocateTarget.organization}`
            : undefined
        }
      >
        {allocateTarget && matchedReceiversData && (
          <form onSubmit={handleConfirmAllocation} className="space-y-4">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
              <p>
                <strong>Available remaining:</strong>{" "}
                {matchedReceiversData.remainingQuantity}{" "}
                {matchedReceiversData.unit}
              </p>
              <p>
                <strong>Receiver requirement:</strong>{" "}
                {allocateTarget.requestedQuantity ??
                  allocateTarget.requiredQuantity}{" "}
                {matchedReceiversData.unit} ({allocateTarget.urgency} urgency)
              </p>
            </div>

            <Input
              label={`Quantity to Allocate (max ${matchedReceiversData.remainingQuantity} ${matchedReceiversData.unit})`}
              type="number"
              min={1}
              max={matchedReceiversData.remainingQuantity}
              required
              value={allocateQty}
              onChange={(e) => setAllocateQty(e.target.value)}
            />

            <Input
              label="Allocation Notes (Optional)"
              placeholder="Pickup window or packaging instructions"
              value={allocateNotes}
              onChange={(e) => setAllocateNotes(e.target.value)}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAllocateTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={allocating}>
                Confirm Allocation
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardLayout>
  );
}
