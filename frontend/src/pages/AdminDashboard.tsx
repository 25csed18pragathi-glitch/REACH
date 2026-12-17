import {
  Bell,
  Building2,
  ClipboardList,
  FileBarChart2,
  GitCompareArrows,
  LayoutDashboard,
  Package,
  RefreshCw,
  ShieldCheck,
  Truck,
  Users,
  UserCheck,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getAdminDashboard } from "../api/adminApi";
import { extractApiErrorMessage } from "../api/client";
import {
  AdminDeliveriesSection,
  AdminMatchingSection,
  AdminNotificationsSection,
} from "../components/admin/AdminOperationsSection";
import { AdminOverviewSection } from "../components/admin/AdminOverviewSection";
import {
  AdminDonorsSection,
  AdminReceiversSection,
  AdminVolunteersSection,
} from "../components/admin/AdminStakeholdersSection";
import { DashboardLayout } from "../components/layout/DashboardLayout";
import type { SidebarNavItem } from "../components/layout/Sidebar";
import { Button } from "../components/ui/Button";
import { PageLoader } from "../components/ui/Spinner";
import { ErrorState } from "../components/ui/StateViews";
import { useAuth } from "../context/AuthContext";
import type { AdminDashboardData } from "../types";
import { AdminAuditLogsSection } from "./AdminAuditLogs";
import { AdminDonationsSection } from "./AdminDonations";
import { AdminReportsSection } from "./AdminReports";
import { AdminUsersSection } from "./AdminUsers";

type AdminSection =
  | "overview"
  | "users"
  | "donors"
  | "receivers"
  | "volunteers"
  | "donations"
  | "matching"
  | "deliveries"
  | "reports"
  | "audit-logs"
  | "notifications";

const VALID_SECTIONS = new Set<AdminSection>([
  "overview",
  "users",
  "donors",
  "receivers",
  "volunteers",
  "donations",
  "matching",
  "deliveries",
  "reports",
  "audit-logs",
  "notifications",
]);

export function AdminDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { section } = useParams<{ section?: string }>();

  const activeSection: AdminSection =
    section && VALID_SECTIONS.has(section as AdminSection)
      ? (section as AdminSection)
      : "overview";

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAdminDashboard();
      setDashboard(data);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load admin dashboard."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleSelectSection = (next: string) => {
    if (next === "overview") {
      navigate("/admin");
    } else {
      navigate(`/admin/${next}`);
    }
  };

  const navItems: SidebarNavItem[] = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: "users",
      label: "Users",
      icon: <Users className="h-4 w-4" />,
      badge: dashboard?.kpis.totalUsers,
    },
    {
      id: "donors",
      label: "Donors",
      icon: <Building2 className="h-4 w-4" />,
      badge: dashboard?.kpis.totalDonors,
    },
    {
      id: "receivers",
      label: "Receivers",
      icon: <UserCheck className="h-4 w-4" />,
      badge: dashboard?.kpis.totalReceivers,
    },
    {
      id: "volunteers",
      label: "Volunteers",
      icon: <Truck className="h-4 w-4" />,
      badge: dashboard?.kpis.totalVolunteers,
    },
    {
      id: "donations",
      label: "Donations",
      icon: <Package className="h-4 w-4" />,
      badge: dashboard?.kpis.totalDonations,
    },
    {
      id: "matching",
      label: "Resource Matching",
      icon: <GitCompareArrows className="h-4 w-4" />,
      badge: dashboard?.kpis.successfulAllocations,
    },
    {
      id: "deliveries",
      label: "Deliveries",
      icon: <ClipboardList className="h-4 w-4" />,
      badge: dashboard?.kpis.activeDeliveries,
    },
    {
      id: "reports",
      label: "Reports",
      icon: <FileBarChart2 className="h-4 w-4" />,
    },
    {
      id: "audit-logs",
      label: "Audit Logs",
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      id: "notifications",
      label: "Notifications",
      icon: <Bell className="h-4 w-4" />,
      badge: dashboard?.alerts.length || undefined,
    },
  ];

  const sectionTitleMap: Record<AdminSection, { title: string; desc: string }> =
    {
      overview: {
        title: "Admin Operations Dashboard",
        desc: "Real-time platform health, resource distribution analytics, and operational alerts.",
      },
      users: {
        title: "User Management",
        desc: "Search, inspect profiles, and activate, deactivate, suspend, or restore accounts.",
      },
      donors: {
        title: "Donor Management",
        desc: "Monitor donor contributions, inactive accounts, expired surplus, and issues.",
      },
      receivers: {
        title: "Receiver Management",
        desc: "Track partner shelters, urgent resource requirements, claims, and allocations.",
      },
      volunteers: {
        title: "Volunteer Management",
        desc: "Coordinate volunteer availability, completion performance, and service history.",
      },
      donations: {
        title: "Donation & Resource Monitoring",
        desc: "Inspect surplus quantities, deadlines, pickup map pins, and allocations.",
      },
      matching: {
        title: "Resource Matching Monitoring",
        desc: "Monitor match scores, recommendations, partial allocations, and fairness coverage.",
      },
      deliveries: {
        title: "Delivery Monitoring",
        desc: "Inspect static pickup/drop-off routes and assign or reassign volunteers.",
      },
      reports: {
        title: "Reports & Analytics",
        desc: "Generate daily, weekly, and monthly summaries with CSV export.",
      },
      "audit-logs": {
        title: "Admin Activity & Audit Logs",
        desc: "Review immutable records of all sensitive administrative operations.",
      },
      notifications: {
        title: "Notifications & System Alerts",
        desc: "Monitor urgent requirements, expired donations, and workflow exceptions.",
      },
    };

  const currentHeader = sectionTitleMap[activeSection];

  return (
    <DashboardLayout
      sidebarTitle="Admin Console"
      sidebarSubtitle={user?.organization || user?.name || "REACH Operations"}
      navItems={navItems}
      activeNavId={activeSection}
      onSelectNav={handleSelectSection}
      pageTitle={currentHeader.title}
      pageDescription={currentHeader.desc}
      headerAction={
        <Button
          variant="outline"
          size="sm"
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={loadDashboard}
        >
          Refresh Overview
        </Button>
      }
    >
      {activeSection === "overview" &&
        (loading && !dashboard ? (
          <PageLoader label="Loading admin operations dashboard..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDashboard} />
        ) : (
          dashboard && (
            <AdminOverviewSection
              data={dashboard}
              onNavigateSection={handleSelectSection}
            />
          )
        ))}

      {activeSection === "users" && (
        <AdminUsersSection onRefreshDashboard={loadDashboard} />
      )}
      {activeSection === "donors" && <AdminDonorsSection />}
      {activeSection === "receivers" && <AdminReceiversSection />}
      {activeSection === "volunteers" && (
        <AdminVolunteersSection
          onNavigateDeliveries={() => handleSelectSection("deliveries")}
        />
      )}
      {activeSection === "donations" && (
        <AdminDonationsSection onRefreshDashboard={loadDashboard} />
      )}
      {activeSection === "matching" && <AdminMatchingSection />}
      {activeSection === "deliveries" && (
        <AdminDeliveriesSection onRefreshDashboard={loadDashboard} />
      )}
      {activeSection === "reports" && <AdminReportsSection />}
      {activeSection === "audit-logs" && <AdminAuditLogsSection />}
      {activeSection === "notifications" && <AdminNotificationsSection />}
    </DashboardLayout>
  );
}
