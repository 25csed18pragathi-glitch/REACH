import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Leaf,
  Package,
  Truck,
  Users,
  XCircle,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AdminDashboardData } from "../../types";
import { Badge } from "../ui/Badge";
import { Card, CardHeader, StatCard } from "../ui/Card";
import { EmptyState } from "../ui/StateViews";

const STATUS_COLORS = ["#059669", "#d97706", "#0284c7", "#e11d48"];

interface AdminOverviewSectionProps {
  data: AdminDashboardData;
  onNavigateSection: (section: string) => void;
}

export function AdminOverviewSection({
  data,
  onNavigateSection,
}: AdminOverviewSectionProps) {
  const { kpis, charts, recentActivities, alerts } = data;

  return (
    <div className="space-y-6">
      {/* Primary KPI Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Registered Users"
          value={kpis.totalUsers}
          helper={`${kpis.totalDonors} Donors · ${kpis.totalReceivers} Receivers · ${kpis.totalVolunteers} Volunteers`}
          icon={<Users className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label="Donations & Food"
          value={kpis.totalDonations}
          helper={`${kpis.totalFoodDonations} Food · ${kpis.availableDonations} Available now`}
          icon={<Package className="h-5 w-5" />}
          tone="sky"
        />
        <StatCard
          label="Requests & Allocations"
          value={kpis.successfulAllocations}
          helper={`${kpis.pendingRequests} Pending · ${kpis.approvedRequests} Approved`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label="Food Wastage Prevented"
          value={`${kpis.estimatedFoodWastagePrevented} units`}
          helper={`${kpis.totalResourcesDistributed} total units distributed`}
          icon={<Leaf className="h-5 w-5" />}
          tone="amber"
        />
      </div>

      {/* Secondary Operational KPI Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Active Deliveries"
          value={kpis.activeDeliveries}
          helper="Assigned through In Transit"
          icon={<Truck className="h-5 w-5" />}
          tone="sky"
        />
        <StatCard
          label="Completed Deliveries"
          value={kpis.completedDeliveries}
          helper="Verified fulfilled handoffs"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label="Expired / Cancelled"
          value={kpis.cancelledDonations}
          helper={`${kpis.expiredDonations} expired listings`}
          icon={<XCircle className="h-5 w-5" />}
          tone="amber"
        />
        <StatCard
          label="Account Health"
          value={kpis.activeUsers}
          helper={`${kpis.suspendedUsers} suspended accounts`}
          icon={<Activity className="h-5 w-5" />}
          tone="slate"
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader
            title="User Registration Trends"
            subtitle="Registrations by role over time"
          />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.userRegistrationTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="donors"
                  name="Donors"
                  stackId="1"
                  stroke="#059669"
                  fill="#a7f3d0"
                />
                <Area
                  type="monotone"
                  dataKey="receivers"
                  name="Receivers"
                  stackId="1"
                  stroke="#0284c7"
                  fill="#bae6fd"
                />
                <Area
                  type="monotone"
                  dataKey="volunteers"
                  name="Volunteers"
                  stackId="1"
                  stroke="#d97706"
                  fill="#fde68a"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Donations Over Time"
            subtitle="Daily posted donation volume and units"
          />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.donationsOverTime}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="units"
                  name="Total Units"
                  stroke="#059669"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="count"
                  name="Listings"
                  stroke="#0284c7"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5">
          <CardHeader
            title="Resource Distribution by Category"
            subtitle="Available vs. allocated vs. unfulfilled units"
          />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.resourceDistributionByCategory}>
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
                  name="Unfulfilled"
                  fill="#d97706"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader
            title="Donation Status"
            subtitle="Current listing lifecycle"
          />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.donationStatusDistribution}
                  dataKey="count"
                  nameKey="status"
                  outerRadius={72}
                  label
                >
                  {charts.donationStatusDistribution.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={STATUS_COLORS[idx % STATUS_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader
            title="Requests vs. Allocations"
            subtitle="Claim demand vs. fulfilled matches"
          />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.requestsVsAllocations}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="category" stroke="#64748b" fontSize={12} />
                <YAxis stroke="#64748b" fontSize={12} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar
                  dataKey="requests"
                  name="Requests"
                  fill="#0284c7"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="allocations"
                  name="Allocations"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Charts Row 3 */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Volunteer Performance"
            subtitle="Completed, active, and failed/cancelled tasks"
          />
          {charts.volunteerPerformance.length === 0 ? (
            <EmptyState
              title="No volunteer data yet"
              description="Registered volunteers and their task metrics appear here."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.volunteerPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="completedDeliveries"
                    name="Completed"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="activeTasks"
                    name="Active"
                    fill="#0284c7"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="failedOrCancelled"
                    name="Failed/Cancelled"
                    fill="#e11d48"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Monthly Food Distribution Trends"
            subtitle="Donated food units vs. distributed units"
          />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthlyFoodDistributionTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" stroke="#64748b" fontSize={12} />
                <YAxis stroke="#64748b" fontSize={12} />
                <Tooltip />
                <Legend />
                <Bar
                  dataKey="donatedUnits"
                  name="Donated Food"
                  fill="#d97706"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="distributedUnits"
                  name="Distributed Food"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Recent Activities & Important Alerts */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Important Platform Alerts"
            subtitle="Urgent requirements, expired surplus, and workflow exceptions"
            action={
              <button
                type="button"
                onClick={() => onNavigateSection("notifications")}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                View all alerts
              </button>
            }
          />
          {alerts.length === 0 ? (
            <EmptyState
              title="All systems healthy"
              description="No urgent requirements, expired donations, or delivery failures detected."
            />
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {alerts.slice(0, 8).map((alert) => (
                <div
                  key={alert.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        alert.severity === "critical"
                          ? "text-rose-600"
                          : alert.severity === "warning"
                            ? "text-amber-600"
                            : "text-sky-600"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {alert.title}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {alert.message}
                      </p>
                    </div>
                  </div>
                  <Badge
                    tone={
                      alert.severity === "critical"
                        ? "rose"
                        : alert.severity === "warning"
                          ? "amber"
                          : "sky"
                    }
                    className="capitalize shrink-0"
                  >
                    {alert.severity}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Recent Platform Activity"
            subtitle="Latest administrative actions, allocations, and requests"
            action={
              <button
                type="button"
                onClick={() => onNavigateSection("audit-logs")}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                Open audit logs
              </button>
            }
          />
          {recentActivities.length === 0 ? (
            <EmptyState
              title="No recent activities"
              description="Recent actions across donors, receivers, volunteers, and admins appear here."
            />
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {recentActivities.map((act) => (
                <div
                  key={act.id}
                  className="p-3 rounded-xl border border-slate-200 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Clock className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        {act.title}
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {act.description}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {new Date(act.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
