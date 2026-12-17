import {
  Bell,
  CheckCheck,
  HeartHandshake,
  LogOut,
  Menu,
  User as UserIcon,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../../api/notificationApi";
import { useAuth } from "../../context/AuthContext";
import type { AppNotification } from "../../types";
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
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      return;
    }
    let active = true;
    fetchNotifications()
      .then((items) => {
        if (active) setNotifications(items);
      })
      .catch(() => {
        // Ignore transient fetch errors in navbar polling
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, location.pathname]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkRead = async (id: string) => {
    try {
      const updated = await markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? updated : n))
      );
    } catch {
      // Ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // Ignore
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const dashboardPath =
    user?.role === "receiver"
      ? "/receiver"
      : user?.role === "volunteer"
        ? "/volunteer"
        : user?.role === "admin"
          ? "/admin"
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
          <Link
            to="/matching"
            className={`hover:text-emerald-700 ${
              location.pathname.startsWith("/matching")
                ? "text-emerald-700 font-semibold"
                : ""
            }`}
          >
            Matching
          </Link>
          {user?.role === "admin" && (
            <Link
              to="/admin"
              className={`hover:text-emerald-700 ${
                location.pathname.startsWith("/admin")
                  ? "text-emerald-700 font-semibold"
                  : ""
              }`}
            >
              Admin
            </Link>
          )}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {isAuthenticated && user ? (
            <>
              <div className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  className="relative p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">
                        Notifications
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500 text-center">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleMarkRead(n.id)}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 cursor-pointer ${
                              n.isRead ? "bg-white" : "bg-emerald-50/50"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900">
                                {n.title}
                              </span>
                              {!n.isRead && (
                                <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                              {n.message}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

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
            <Link
              to="/matching"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1.5 hover:text-emerald-700"
            >
              Matching
            </Link>
            {user?.role === "admin" && (
              <Link
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-emerald-700"
              >
                Admin
              </Link>
            )}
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
