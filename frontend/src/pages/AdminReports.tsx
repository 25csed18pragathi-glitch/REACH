import { Download, FileBarChart2, Leaf, Truck } from "lucide-react";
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
import { downloadAdminReportCsv, getAdminReports } from "../api/adminApi";
import { extractApiErrorMessage } from "../api/client";
import { Badge, getCategoryTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, StatCard } from "../components/ui/Card";
import { Input, Select } from "../components/ui/Input";
import { PageLoader } from "../components/ui/Spinner";
import { ErrorState } from "../components/ui/StateViews";
import { Table, type TableColumn } from "../components/ui/Table";
import { useToast } from "../context/ToastContext";
import type { AdminReportResponse, AdminVolunteerRecord, Donation } from "../types";

export function AdminReportsSection() {
  const toast = useToast();
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly">("daily");
  const [category, setCategory] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [report, setReport] = useState<AdminReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminReports({
        period,
        category,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setReport(res);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to generate report."));
    } finally {
      setLoading(false);
    }
  }, [period, category, startDate, endDate]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const blob = await downloadAdminReportCsv({
        period,
        category,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `reach_admin_report_${period}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Report Exported", `Downloaded CSV (${period}).`);
    } catch (err) {
      toast.error("Export Failed", extractApiErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const donorCols: TableColumn<AdminReportResponse["donorContributions"][number]>[] =
    [
      {
        key: "donor",
        header: "Donor",
        render: (d) => (
          <span className="font-semibold text-slate-900">{d.donorName}</span>
        ),
      },
      {
        key: "count",
        header: "Donations",
        render: (d) => <span>{d.donationsCount}</span>,
      },
      {
        key: "total",
        header: "Total Units",
        render: (d) => <span>{d.totalUnits}</span>,
      },
      {
        key: "dist",
        header: "Distributed Units",
        render: (d) => (
          <strong className="text-emerald-700">{d.distributedUnits}</strong>
        ),
      },
    ];

  const volunteerCols: TableColumn<AdminVolunteerRecord>[] = [
    {
      key: "name",
      header: "Volunteer",
      render: (v) => (
        <div>
          <p className="font-semibold text-slate-900">{v.name}</p>
          <p className="text-xs text-slate-500">{v.email}</p>
        </div>
      ),
    },
    {
      key: "active",
      header: "Active",
      render: (v) => <span>{v.activeTasksCount}</span>,
    },
    {
      key: "completed",
      header: "Completed",
      render: (v) => (
        <strong className="text-emerald-700">{v.completedDeliveriesCount}</strong>
      ),
    },
    {
      key: "failed",
      header: "Failed / Cancelled",
      render: (v) => <span>{v.failedTasksCount + v.cancelledTasksCount}</span>,
    },
    {
      key: "rate",
      header: "Completion Rate",
      render: (v) => <Badge tone="emerald">{v.completionRate}%</Badge>,
    },
  ];

  const expiredCols: TableColumn<Donation>[] = [
    {
      key: "title",
      header: "Resource",
      render: (d) => (
        <div>
          <p className="font-semibold text-slate-900">{d.title}</p>
          <p className="text-xs text-slate-500">{d.donorName}</p>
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
      key: "rem",
      header: "Unclaimed Quantity",
      render: (d) => (
        <span className="text-rose-700 font-semibold">
          {d.remainingQuantity} {d.unit}
        </span>
      ),
    },
    {
      key: "deadline",
      header: "Deadline",
      render: (d) => (
        <span className="text-xs text-slate-500">
          {new Date(d.pickupDeadline).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Reports & Analytics"
          subtitle="Generate daily, weekly, and monthly platform reports with CSV export."
          action={
            <Button
              size="sm"
              loading={exporting}
              icon={<Download className="h-4 w-4" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
          }
        />

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Select
            label="Aggregation Period"
            value={period}
            onChange={(e) =>
              setPeriod(e.target.value as "daily" | "weekly" | "monthly")
            }
            options={[
              { value: "daily", label: "Daily" },
              { value: "weekly", label: "Weekly" },
              { value: "monthly", label: "Monthly" },
            ]}
          />
          <Select
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            options={[
              { value: "ALL", label: "All Categories" },
              { value: "Food", label: "Food" },
              { value: "Clothes", label: "Clothes" },
              { value: "Essentials", label: "Essentials" },
            ]}
          />
          <Input
            label="Start Date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Input
            label="End Date"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
      </Card>

      {loading && !report ? (
        <PageLoader label="Generating report..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadReport} />
      ) : (
        report && (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Donations in Range"
                value={report.summary.totalDonations}
                helper={`${report.summary.totalDonatedUnits} total units posted`}
                icon={<FileBarChart2 className="h-5 w-5" />}
                tone="emerald"
              />
              <StatCard
                label="Allocations & Claims"
                value={report.summary.successfulAllocations}
                helper={`${report.summary.totalRequests} requests · ${report.summary.totalDistributedUnits} units distributed`}
                icon={<FileBarChart2 className="h-5 w-5" />}
                tone="sky"
              />
              <StatCard
                label="Delivery Completion"
                value={`${report.summary.deliveryCompletionRate}%`}
                helper={`${report.summary.completedDeliveries} of ${report.summary.totalDeliveries} deliveries`}
                icon={<Truck className="h-5 w-5" />}
                tone="emerald"
              />
              <StatCard
                label="Food Wastage Prevented"
                value={`${report.summary.estimatedFoodWastagePrevented} units`}
                helper={`${report.summary.expiredResourcesCount} expired listings (${report.summary.expiredUnits} units)`}
                icon={<Leaf className="h-5 w-5" />}
                tone="amber"
              />
            </div>

            <Card>
              <CardHeader
                title={`Resource Volume (${report.filters.period.toUpperCase()})`}
                subtitle="Donated, allocated, and expired units across selected period buckets"
              />
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="donatedUnits"
                      name="Donated Units"
                      fill="#0284c7"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="allocatedUnits"
                      name="Distributed Units"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="expiredUnits"
                      name="Expired Units"
                      fill="#e11d48"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <div className="grid lg:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="text-base font-semibold text-slate-900">
                  Donor Contributions
                </h3>
                <Table
                  columns={donorCols}
                  data={report.donorContributions}
                  rowKey={(d) => d.donorId}
                  emptyTitle="No donor activity in selected range"
                  emptyDescription="Try widening the date range or selecting All Categories."
                />
              </div>

              <div className="space-y-3">
                <h3 className="text-base font-semibold text-slate-900">
                  Volunteer Performance
                </h3>
                <Table
                  columns={volunteerCols}
                  data={report.volunteerPerformance}
                  rowKey={(v) => v.id}
                  emptyTitle="No volunteer records"
                  emptyDescription="Volunteer metrics appear once volunteer accounts exist."
                />
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-base font-semibold text-slate-900">
                Expired Resources in Range
              </h3>
              <Table
                columns={expiredCols}
                data={report.expiredResources}
                rowKey={(d) => d.id}
                emptyTitle="No expired resources in range"
                emptyDescription="Great news — zero expired surplus items in this filter window."
              />
            </div>
          </>
        )
      )}
    </div>
  );
}

export default AdminReportsSection;
