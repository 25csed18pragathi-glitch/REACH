import { Info } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Navbar } from "./Navbar";
import { Sidebar, type SidebarNavItem } from "./Sidebar";

interface DashboardLayoutProps {
  sidebarTitle: string;
  sidebarSubtitle?: string;
  navItems: SidebarNavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  pageTitle: string;
  pageDescription?: string;
  headerAction?: ReactNode;
  usingMockData?: boolean;
  children: ReactNode;
}

export function DashboardLayout({
  sidebarTitle,
  sidebarSubtitle,
  navItems,
  activeNavId,
  onSelectNav,
  pageTitle,
  pageDescription,
  headerAction,
  usingMockData = false,
  children,
}: DashboardLayoutProps) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar
        showSidebarToggle
        onToggleSidebar={() => setMobileSidebarOpen((prev) => !prev)}
      />

      <div className="flex flex-1 max-w-7xl w-full mx-auto">
        <Sidebar
          title={sidebarTitle}
          subtitle={sidebarSubtitle}
          items={navItems}
          activeId={activeNavId}
          onSelect={onSelectNav}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
          {usingMockData && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs sm:text-sm text-amber-900">
              <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Demo Fallback Active:</strong> Backend endpoints for
                this module are not deployed yet, so changes are saved locally
                via the temporary mock layer and will automatically switch to
                FastAPI once available.
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {pageTitle}
              </h1>
              {pageDescription && (
                <p className="text-sm text-slate-600 mt-1">{pageDescription}</p>
              )}
            </div>
            {headerAction && <div className="shrink-0">{headerAction}</div>}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
