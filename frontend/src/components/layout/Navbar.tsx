import { HeartHandshake, LogOut, Menu, User as UserIcon, X } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";

interface NavbarProps {
  onToggleSidebar?: () => void;
  showSidebarToggle?: boolean;
}

export function Navbar({
  onToggleSidebar,
  showSidebarToggle = false,
}: NavbarProps) {
  const { user, isAuthenticated, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const dashboardPath =
    user?.role === "receiver"
      ? "/receiver"
      : user?.role === "volunteer"
        ? "/volunteer"
        : "/donor";

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {showSidebarToggle && onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Toggle sidebar"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
          <Link to="/" className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <HeartHandshake className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="font-bold text-lg tracking-tight text-slate-900 block">
                REACH
              </span>
              <span className="hidden sm:block text-[11px] text-slate-500">
                Resource Exchange &amp; Community Help
              </span>
            </div>
          </Link>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <Link
            to="/"
            className={`hover:text-emerald-700 ${
              location.pathname === "/" ? "text-emerald-700 font-semibold" : ""
            }`}
          >
            Home
          </Link>
          <Link
            to="/donor"
            className={`hover:text-emerald-700 ${
              location.pathname.startsWith("/donor")
                ? "text-emerald-700 font-semibold"
                : ""
            }`}
          >
            Donor Hub
          </Link>
          <Link
            to="/receiver"
            className={`hover:text-emerald-700 ${
              location.pathname.startsWith("/receiver")
                ? "text-emerald-700 font-semibold"
                : ""
            }`}
          >
            Receiver Hub
          </Link>
          <Link
            to="/volunteer"
            className={`hover:text-emerald-700 ${
              location.pathname.startsWith("/volunteer")
                ? "text-emerald-700 font-semibold"
                : ""
            }`}
          >
            Volunteers
          </Link>
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {isAuthenticated && user ? (
            <>
              <Link
                to={dashboardPath}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100"
              >
                <UserIcon className="h-4 w-4 text-slate-500" />
                <span className="text-sm font-medium text-slate-800 max-w-[140px] truncate">
                  {user.name}
                </span>
                <Badge tone="emerald" className="capitalize">
                  {user.role}
                </Badge>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                icon={<LogOut className="h-4 w-4" />}
              >
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link to="/auth?mode=login">
                <Button variant="ghost" size="sm">
                  Log in
                </Button>
              </Link>
              <Link to="/auth?mode=register">
                <Button variant="primary" size="sm">
                  Get Started
                </Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          {mobileMenuOpen ? (
            <X className="h-5 w-5" />
          ) : (
            <Menu className="h-5 w-5" />
          )}
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
          <div className="flex flex-col gap-2 text-sm font-medium text-slate-700">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-emerald-700"
            >
              Home
            </Link>
            <Link
              to="/donor"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-emerald-700"
            >
              Donor Hub
            </Link>
            <Link
              to="/receiver"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-emerald-700"
            >
              Receiver Hub
            </Link>
            <Link
              to="/volunteer"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-emerald-700"
            >
              Volunteers
            </Link>
          </div>
          <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
            {isAuthenticated && user ? (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                icon={<LogOut className="h-4 w-4" />}
              >
                Sign out ({user.name})
              </Button>
            ) : (
              <>
                <Link
                  to="/auth?mode=login"
                  className="flex-1"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Button variant="outline" size="sm" className="w-full">
                    Log in
                  </Button>
                </Link>
                <Link
                  to="/auth?mode=register"
                  className="flex-1"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Button variant="primary" size="sm" className="w-full">
                    Get Started
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
