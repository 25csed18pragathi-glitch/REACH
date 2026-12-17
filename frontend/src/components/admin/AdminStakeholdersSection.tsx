import { Eye, ShieldAlert, ToggleLeft, ToggleRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  getAdminDonorDetail,
  getAdminDonors,
  getAdminReceiverDetail,
  getAdminReceivers,
  getAdminVolunteerDetail,
  getAdminVolunteers,
  updateAdminUserStatus,
  updateAdminVolunteerAvailability,
} from "../../api/adminApi";
import { extractApiErrorMessage } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import type {
  AdminDonorDetail,
  AdminDonorRecord,
  AdminReceiverDetail,
  AdminReceiverRecord,
  AdminVolunteerDetail,
  AdminVolunteerRecord,
  PaginatedResponse,
} from "../../types";
import {
  Badge,
  getCategoryTone,
  getDonationStatusTone,
  getRequestStatusTone,
} from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { PageLoader } from "../ui/Spinner";
import { ErrorState } from "../ui/StateViews";
import { Table, type TableColumn } from "../ui/Table";
import { PaginationControls } from "./PaginationControls";

export function AdminDonorsSection() {
  const toast = useToast();
  const [data, setData] = useState<PaginatedResponse<AdminDonorRecord> | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [inactiveOnly, setInactiveOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AdminDonorDetail | null>(null);

  const loadDonors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminDonors({
        search,
        inactiveOnly,
        page,
        pageSize: 10,
      });
      setData(res);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load donors."));
    } finally {
      setLoading(false);
    }
  }, [search, inactiveOnly, page]);

  useEffect(() => {
    loadDonors();
  }, [loadDonors]);

  const handleInspect = async (donorId: string) => {
    try {
      const res = await getAdminDonorDetail(donorId);
      setDetail(res);
    } catch (err) {
      toast.error("Failed to load donor", extractApiErrorMessage(err));
    }
  };

  const columns: TableColumn<AdminDonorRecord>[] = [
    {
      key: "donor",
      header: "Donor",
      render: (d) => (
        <div>
          <p className="font-semibold text-slate-900">
            {d.organization || d.name}
          </p>
          <p className="text-xs text-slate-500">
            {d.name} · {d.email}
          </p>
        </div>
      ),
    },
    {
      key: "donations",
      header: "Donations",
      render: (d) => (
        <span className="text-xs">
          <strong>{d.totalDonations}</strong> total · {d.activeDonations}{" "}
          active · {d.completedDonations} completed
        </span>
      ),
    },
    {
      key: "units",
      header: "Contribution",
      render: (d) => (
        <span className="text-xs">
          <strong className="text-emerald-700">{d.distributedUnits}</strong> /{" "}
          {d.totalUnitsPosted} units
        </span>
      ),
    },
    {
      key: "health",
      header: "Status & Issues",
      render: (d) => (
        <div className="flex flex-wrap gap-1.5">
          {d.isInactiveDonor ? (
            <Badge tone="amber">Inactive Donor</Badge>
          ) : (
            <Badge tone="emerald">Active</Badge>
          )}
          {d.issuesCount > 0 && (
            <Badge tone="rose">{d.issuesCount} expired</Badge>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Profile",
      align: "right",
      render: (d) => (
        <Button
          size="sm"
          variant="outline"
          icon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => handleInspect(d.id)}
        >
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Donor Management"
          subtitle="Monitor donor contributions, inactive donors, expired surplus, and reported issues."
          action={
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={inactiveOnly}
                onChange={(e) => {
                  setInactiveOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Inactive donors only
            </label>
          }
        />
        <Input
          label="Search Donors"
          placeholder="Filter by donor name, organization, or email..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Card>

      {loading && !data ? (
        <PageLoader label="Loading donors..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDonors} />
      ) : (
        data && (
          <>
            <Table
              columns={columns}
              data={data.items}
              rowKey={(d) => d.id}
              emptyTitle="No donors found"
              emptyDescription="Try clearing search or inactivity filters."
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
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.donor.organization || detail?.donor.name || "Donor Profile"}
        subtitle={detail?.donor.email}
        size="xl"
      >
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="grid sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Total Posted</p>
                <p className="text-lg font-bold">{detail.stats.totalDonations}</p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Active</p>
                <p className="text-lg font-bold text-emerald-700">
                  {detail.stats.activeDonations}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Completed</p>
                <p className="text-lg font-bold text-sky-700">
                  {detail.stats.completedDonations}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Expired / Rejected</p>
                <p className="text-lg font-bold text-rose-700">
                  {detail.stats.expiredDonations} /{" "}
                  {detail.stats.rejectedRequestsCount}
                </p>
              </div>
            </div>

            {detail.issues.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Reported Issues &amp; Expiry Alerts
                </h4>
                <div className="space-y-1.5">
                  {detail.issues.map((issue) => (
                    <div
                      key={issue.id}
                      className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-900 flex items-center gap-2"
                    >
                      <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
                      <span>{issue.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Donation History ({detail.donations.length})
              </h4>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {detail.donations.map((don) => (
                  <div
                    key={don.id}
                    className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{don.title}</p>
                      <p className="text-slate-500">
                        {don.remainingQuantity} / {don.quantity} {don.unit} ·{" "}
                        {don.location}
                      </p>
                    </div>
                    <Badge tone={getDonationStatusTone(don.status)}>
                      {don.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminReceiversSection() {
  const toast = useToast();
  const [data, setData] =
    useState<PaginatedResponse<AdminReceiverRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AdminReceiverDetail | null>(null);

  const loadReceivers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminReceivers({
        search,
        urgentOnly,
        page,
        pageSize: 10,
      });
      setData(res);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load receivers."));
    } finally {
      setLoading(false);
    }
  }, [search, urgentOnly, page]);

  useEffect(() => {
    loadReceivers();
  }, [loadReceivers]);

  const handleInspect = async (receiverId: string) => {
    try {
      const res = await getAdminReceiverDetail(receiverId);
      setDetail(res);
    } catch (err) {
      toast.error("Failed to load receiver", extractApiErrorMessage(err));
    }
  };

  const columns: TableColumn<AdminReceiverRecord>[] = [
    {
      key: "receiver",
      header: "Receiver / Shelter",
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">
            {r.organization || r.name}
          </p>
          <p className="text-xs text-slate-500">
            {r.name} · {r.email}
          </p>
        </div>
      ),
    },
    {
      key: "urgency",
      header: "Urgency & Reach",
      render: (r) => (
        <div className="space-y-1">
          <Badge
            tone={
              r.urgencyLevel === "Critical"
                ? "rose"
                : r.urgencyLevel === "High"
                  ? "amber"
                  : "slate"
            }
          >
            {r.urgencyLevel}
          </Badge>
          <p className="text-xs text-slate-500">
            {r.beneficiariesCount} beneficiaries · {r.preferredRadiusKm} km
          </p>
        </div>
      ),
    },
    {
      key: "reqs",
      header: "Requirements",
      render: (r) => (
        <span className="text-xs">
          <strong>{r.openRequirementsCount}</strong> open ·{" "}
          {r.fulfilledRequirementsCount} fulfilled
        </span>
      ),
    },
    {
      key: "activity",
      header: "Requests / Allocations",
      render: (r) => (
        <span className="text-xs">
          {r.submittedRequestsCount} requests ·{" "}
          <strong className="text-emerald-700">{r.allocationsCount}</strong>{" "}
          allocations
        </span>
      ),
    },
    {
      key: "actions",
      header: "Profile",
      align: "right",
      render: (r) => (
        <Button
          size="sm"
          variant="outline"
          icon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => handleInspect(r.id)}
        >
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Receiver Management"
          subtitle="Monitor partner shelters, open & urgent requirements, requests, and allocation history."
          action={
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={urgentOnly}
                onChange={(e) => {
                  setUrgentOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Urgent needs only
            </label>
          }
        />
        <Input
          label="Search Receivers"
          placeholder="Filter by organization, contact name, or email..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Card>

      {loading && !data ? (
        <PageLoader label="Loading receivers..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadReceivers} />
      ) : (
        data && (
          <>
            <Table
              columns={columns}
              data={data.items}
              rowKey={(r) => r.id}
              emptyTitle="No receivers found"
              emptyDescription="Adjust search or urgency filter."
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
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.profile.organization || "Receiver Profile"}
        subtitle={
          detail
            ? `${detail.receiver.email} · Radius: ${detail.profile.preferredRadiusKm} km`
            : undefined
        }
        size="xl"
      >
        {detail && (
          <div className="space-y-5 text-sm">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Resource Requirements ({detail.requirements.length})
              </h4>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {detail.requirements.map((req) => (
                  <div
                    key={req.id}
                    className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Badge tone={getCategoryTone(req.category)}>
                        {req.category}
                      </Badge>
                      <span>
                        Fulfilled {req.fulfilledQuantity} /{" "}
                        {req.requiredQuantity} units ({req.urgency})
                      </span>
                    </div>
                    <Badge
                      tone={req.status === "Fulfilled" ? "emerald" : "amber"}
                    >
                      {req.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Submitted Requests ({detail.requests.length})
              </h4>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {detail.requests.map((r) => (
                  <div
                    key={r.id}
                    className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                  >
                    <span>
                      <strong>{r.donationTitle}</strong> ({r.requestedQuantity}{" "}
                      {r.unit})
                    </span>
                    <Badge tone={getRequestStatusTone(r.status)}>
                      {r.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminVolunteersSection({
  onNavigateDeliveries,
}: {
  onNavigateDeliveries?: () => void;
}) {
  const toast = useToast();
  const [data, setData] =
    useState<PaginatedResponse<AdminVolunteerRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AdminVolunteerDetail | null>(null);

  const loadVolunteers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminVolunteers({ search, page, pageSize: 10 });
      setData(res);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load volunteers."));
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    loadVolunteers();
  }, [loadVolunteers]);

  const handleToggleAvailability = async (vol: AdminVolunteerRecord) => {
    try {
      await updateAdminVolunteerAvailability(
        vol.id,
        !vol.volunteerAvailable,
        "Admin availability toggle"
      );
      toast.success(
        "Availability Updated",
        `${vol.name} is now ${!vol.volunteerAvailable ? "Available" : "Unavailable"}.`
      );
      await loadVolunteers();
    } catch (err) {
      toast.error("Update Failed", extractApiErrorMessage(err));
    }
  };

  const handleToggleSuspend = async (vol: AdminVolunteerRecord) => {
    try {
      const next = vol.accountStatus === "suspended" ? "active" : "suspended";
      await updateAdminUserStatus(
        vol.id,
        next,
        next === "suspended"
          ? "Suspended from volunteer operations by admin"
          : "Restored by admin"
      );
      toast.success(
        "Volunteer Account Updated",
        `${vol.name} is now ${next}.`
      );
      await loadVolunteers();
    } catch (err) {
      toast.error("Action Failed", extractApiErrorMessage(err));
    }
  };

  const handleInspect = async (volunteerId: string) => {
    try {
      const res = await getAdminVolunteerDetail(volunteerId);
      setDetail(res);
    } catch (err) {
      toast.error("Failed to load volunteer", extractApiErrorMessage(err));
    }
  };

  const columns: TableColumn<AdminVolunteerRecord>[] = [
    {
      key: "name",
      header: "Volunteer",
      render: (v) => (
        <div>
          <p className="font-semibold text-slate-900">{v.name}</p>
          <p className="text-xs text-slate-500">
            {v.email}
            {v.phone ? ` · ${v.phone}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "availability",
      header: "Availability",
      render: (v) => (
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={v.volunteerAvailable ? "emerald" : "amber"}>
            {v.volunteerAvailable ? "Available" : "Busy / Off-duty"}
          </Badge>
          {v.accountStatus !== "active" && (
            <Badge tone="rose" className="capitalize">
              {v.accountStatus}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "tasks",
      header: "Tasks Summary",
      render: (v) => (
        <span className="text-xs">
          <strong>{v.activeTasksCount}</strong> active ·{" "}
          <strong className="text-emerald-700">
            {v.completedDeliveriesCount}
          </strong>{" "}
          completed · {v.failedTasksCount + v.cancelledTasksCount} failed/cancel
        </span>
      ),
    },
    {
      key: "rate",
      header: "Performance",
      render: (v) => <Badge tone="sky">{v.completionRate}%</Badge>,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (v) => (
        <div className="inline-flex flex-wrap justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            icon={
              v.volunteerAvailable ? (
                <ToggleRight className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <ToggleLeft className="h-3.5 w-3.5" />
              )
            }
            onClick={() => handleToggleAvailability(v)}
          >
            {v.volunteerAvailable ? "Set Busy" : "Set Available"}
          </Button>
          <Button
            size="sm"
            variant={v.accountStatus === "suspended" ? "primary" : "danger"}
            onClick={() => handleToggleSuspend(v)}
          >
            {v.accountStatus === "suspended" ? "Activate" : "Suspend"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            icon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => handleInspect(v.id)}
          >
            History
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Volunteer Management (VM Integration)"
          subtitle="Track volunteer availability, completion performance, service history, and task assignments."
          action={
            onNavigateDeliveries && (
              <Button size="sm" onClick={onNavigateDeliveries}>
                Assign Tasks in Deliveries
              </Button>
            )
          }
        />
        <Input
          label="Search Volunteers"
          placeholder="Filter by volunteer name, email, or phone..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Card>

      {loading && !data ? (
        <PageLoader label="Loading volunteers..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadVolunteers} />
      ) : (
        data && (
          <>
            <Table
              columns={columns}
              data={data.items}
              rowKey={(v) => v.id}
              emptyTitle="No volunteers found"
              emptyDescription="Registered volunteer accounts will appear here."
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
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.volunteer.name || "Volunteer Service History"}
        subtitle={
          detail
            ? `${detail.volunteer.email} · Completion Rate: ${detail.volunteer.completionRate}%`
            : undefined
        }
        size="xl"
      >
        {detail && (
          <div className="space-y-4 text-sm">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Assigned &amp; Completed Deliveries ({detail.deliveries.length})
            </h4>
            {detail.deliveries.length === 0 ? (
              <p className="text-xs text-slate-500">
                No deliveries assigned to this volunteer yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {detail.deliveries.map((deliv) => (
                  <div
                    key={deliv.id}
                    className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {deliv.donationTitle} ({deliv.quantity} {deliv.unit})
                      </p>
                      <p className="text-slate-500">
                        {deliv.pickupLocation} → {deliv.receiverName} (
                        {deliv.distanceKm} km)
                      </p>
                    </div>
                    <Badge
                      tone={
                        deliv.deliveryStatus === "Completed"
                          ? "emerald"
                          : deliv.deliveryStatus === "Failed" ||
                              deliv.deliveryStatus === "Cancelled"
                            ? "rose"
                            : "sky"
                      }
                    >
                      {deliv.deliveryStatus}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
