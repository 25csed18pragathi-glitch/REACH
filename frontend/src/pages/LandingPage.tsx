import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  HeartHandshake,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Truck,
  Users,
  Utensils,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getBackendHealth } from "../api/healthApi";
import { Navbar } from "../components/layout/Navbar";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import type { HealthResponse } from "../types";

const IMPACT_CHART_DATA = [
  { month: "Jul", foodKg: 420, essentialsUnits: 180 },
  { month: "Aug", foodKg: 610, essentialsUnits: 240 },
  { month: "Sep", foodKg: 780, essentialsUnits: 310 },
  { month: "Oct", foodKg: 950, essentialsUnits: 410 },
  { month: "Nov", foodKg: 1180, essentialsUnits: 520 },
  { month: "Dec", foodKg: 1460, essentialsUnits: 640 },
];

export function LandingPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthOffline, setHealthOffline] = useState(false);

  useEffect(() => {
    let active = true;
    getBackendHealth()
      .then((res) => {
        if (active) setHealth(res);
      })
      .catch(() => {
        if (active) setHealthOffline(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-emerald-50/90 via-white to-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100/80 border border-emerald-200 px-3.5 py-1 text-xs font-semibold text-emerald-800">
                <HeartHandshake className="h-3.5 w-3.5" />
                Resource Exchange and Community Help
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 leading-[1.1]">
                REACH
                <span className="block text-emerald-700 text-2xl sm:text-3xl lg:text-4xl font-semibold mt-2">
                  Surplus to support, one connection at a time.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
                Every day, edible meals from events, bakeries, and kitchens go
                to waste while local shelters and families struggle for basic
                food, warm clothing, and daily essentials. REACH bridges that
                last-mile gap with real-time listings, food-safety tracking, and
                radius-based matching.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link to="/auth?mode=register&role=donor">
                  <Button
                    size="lg"
                    icon={<ArrowRight className="h-4 w-4" />}
                  >
                    Donate Surplus Resources
                  </Button>
                </Link>
                <Link to="/auth?mode=register&role=receiver">
                  <Button variant="outline" size="lg">
                    Find Nearby Support
                  </Button>
                </Link>
                <Link to="/auth?mode=login">
                  <Button variant="ghost" size="lg">
                    Sign In
                  </Button>
                </Link>
              </div>
            </div>

            {/* Problem & Solution Snapshot Card */}
            <div className="lg:col-span-5">
              <Card className="bg-white border-emerald-100 shadow-md" padding="lg">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Why REACH Matters
                </p>
                <h2 className="text-xl font-bold text-slate-900 mt-1">
                  Turning perishable surplus into timely relief
                </h2>
                <div className="mt-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <span className="h-9 w-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                      <Utensils className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        The Wastage Gap
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Nearly one-third of prepared food and usable community
                        goods go unused due to fragmented coordination and tight
                        pickup windows.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <ShieldCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        Safety-First Food Exchange
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Structured storage conditions, allergen labels, and
                        pickup deadlines protect every recipient.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="h-9 w-9 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                      <MapPin className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        Hyperlocal Radius Matching
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Shelters and community centers discover verified
                        donations within 1–50 km and claim full or partial
                        quantities.
                      </p>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* How REACH Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 w-full">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <Badge tone="emerald">Simple Workflow</Badge>
          <h2 className="mt-3 text-3xl font-bold text-slate-900">
            How REACH works
          </h2>
          <p className="mt-2 text-slate-600">
            From posting surplus items to verified community handoff in four
            transparent steps.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              step: "01",
              title: "Post Surplus",
              desc: "Donors list food, clothes, or essentials with quantities, photos, storage safety details, and pickup deadlines.",
              icon: <PackageCheck className="h-5 w-5 text-emerald-600" />,
            },
            {
              step: "02",
              title: "Radius Discovery",
              desc: "Receivers configure needed categories and a 1–50 km search radius to see nearby matches on the map.",
              icon: <MapPin className="h-5 w-5 text-sky-600" />,
            },
            {
              step: "03",
              title: "Partial or Full Claim",
              desc: "Receivers request exact quantities they can distribute, and donors approve and allocate inventory.",
              icon: <ClipboardCheck className="h-5 w-5 text-amber-600" />,
            },
            {
              step: "04",
              title: "Volunteer Handoff",
              desc: "Volunteers coordinate pickup and last-mile delivery while both sides track real-time fulfillment status.",
              icon: <Truck className="h-5 w-5 text-emerald-700" />,
            },
          ].map((item) => (
            <Card key={item.step} className="flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center">
                    {item.icon}
                  </span>
                  <span className="text-xs font-bold text-slate-400">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Donor, Receiver, Volunteer Sections */}
      <section className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl font-bold text-slate-900">
              Built for every community role
            </h2>
            <p className="mt-2 text-slate-600">
              Dedicated workspaces keep donors, receivers, and volunteers aligned
              without friction.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {/* Donor */}
            <Card className="flex flex-col justify-between border-emerald-200/80">
              <div>
                <Badge tone="emerald">For Donors</Badge>
                <h3 className="mt-3 text-xl font-bold text-slate-900">
                  Restaurants, Households &amp; Retailers
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Reduce disposal waste and turn excess stock into measurable
                  neighborhood support.
                </p>
                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    Food safety &amp; storage verification
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    Pin pickup location on interactive map
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    Approve partial or full receiver claims
                  </li>
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100">
                <Link to="/donor">
                  <Button variant="primary" className="w-full">
                    Open Donor Dashboard
                  </Button>
                </Link>
              </div>
            </Card>

            {/* Receiver */}
            <Card className="flex flex-col justify-between border-sky-200/80">
              <div>
                <Badge tone="sky">For Receivers</Badge>
                <h3 className="mt-3 text-xl font-bold text-slate-900">
                  NGOs, Shelters &amp; Community Centers
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Discover nearby verified resources matched to your exact
                  categories and capacity.
                </p>
                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-sky-600 shrink-0" />
                    Custom 1–50 km search radius filter
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-sky-600 shrink-0" />
                    Request only the quantity you need
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-sky-600 shrink-0" />
                    Track approvals &amp; received history
                  </li>
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100">
                <Link to="/receiver">
                  <Button variant="secondary" className="w-full">
                    Open Receiver Dashboard
                  </Button>
                </Link>
              </div>
            </Card>

            {/* Volunteer */}
            <Card className="flex flex-col justify-between border-amber-200/80">
              <div>
                <Badge tone="amber">For Volunteers</Badge>
                <h3 className="mt-3 text-xl font-bold text-slate-900">
                  Drivers &amp; Local Coordinators
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Power last-mile pickups so time-sensitive meals and supplies
                  arrive safely on schedule.
                </p>
                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
                    View active pickup routes &amp; deadlines
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
                    Coordinate cold-chain food handoffs
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
                    Verified community service log
                  </li>
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100">
                <Link to="/volunteer">
                  <Button variant="outline" className="w-full">
                    Explore Volunteer Hub
                  </Button>
                </Link>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Impact Statistics */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 w-full">
        <div className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-5">
            <Badge tone="emerald">Community Impact</Badge>
            <h2 className="text-3xl font-bold text-slate-900">
              Measurable relief, month after month
            </h2>
            <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
              Every exchange logged in REACH tracks surplus rescued and families
              supported, giving donors and partner shelters transparent impact
              reporting.
            </p>

            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-2xl font-bold text-emerald-700">5,400+ kg</p>
                <p className="text-xs text-slate-500 mt-1">
                  Surplus food rescued
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-2xl font-bold text-sky-700">2,300+</p>
                <p className="text-xs text-slate-500 mt-1">
                  Clothes &amp; kits shared
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-2xl font-bold text-slate-900">48</p>
                <p className="text-xs text-slate-500 mt-1">
                  Active partner shelters
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-2xl font-bold text-amber-600">94%</p>
                <p className="text-xs text-slate-500 mt-1">
                  On-time pickup rate
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <Card>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Monthly Surplus Redistribution Trend
                  </h3>
                  <p className="text-xs text-slate-500">
                    Food rescued (kg) vs. Clothing &amp; Essentials (units)
                  </p>
                </div>
                <Users className="h-5 w-5 text-emerald-600" />
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={IMPACT_CHART_DATA}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} />
                    <Tooltip />
                    <Bar
                      dataKey="foodKg"
                      name="Food Rescued (kg)"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="essentialsUnits"
                      name="Clothes & Essentials (units)"
                      fill="#0284c7"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-16 w-full">
        <div className="rounded-2xl bg-slate-900 text-white p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold">
              Ready to connect surplus with community need?
            </h2>
            <p className="text-slate-300 mt-2 max-w-xl text-sm sm:text-base">
              Create your Donor, Receiver, or Volunteer account in under a
              minute and start coordinating local resource exchanges.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link to="/auth?mode=register">
              <Button size="lg" variant="primary">
                Create Free Account
              </Button>
            </Link>
            <Link to="/auth?mode=login">
              <Button
                size="lg"
                variant="outline"
                className="bg-transparent border-slate-600 text-white hover:bg-slate-800"
              >
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <div className="flex items-center gap-2.5">
            <HeartHandshake className="h-5 w-5 text-emerald-600" />
            <span className="font-semibold text-slate-800">REACH</span>
            <span>— Surplus to support, one connection at a time.</span>
          </div>

          <div className="flex items-center gap-4">
            {health ? (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                API Online ({health.database})
              </span>
            ) : healthOffline ? (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-full">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                API Offline
              </span>
            ) : (
              <span className="text-xs text-slate-400">Checking API...</span>
            )}
            <span className="text-xs">&copy; {new Date().getFullYear()} REACH</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
