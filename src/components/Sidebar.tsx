"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  Users,
  CheckSquare,
  FileText,
  Calendar,
  FilePlus,
  History,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  User as UserIcon,
  FolderKanban,
  Columns3,
  ListChecks,
  BarChart3,
  Clock,
  Bell,
} from "lucide-react";
import { toast } from "sonner";

interface SidebarProps {
  role: "ADMIN" | "EMPLOYEE";
  userName?: string;
  userEmail?: string;
}

export default function Sidebar({ role, userName, userEmail }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<{ name: string; email: string } | null>(
    userName && userEmail ? { name: userName, email: userEmail } : null
  );
  const [presence, setPresence] = useState<string>("Available");
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<
    Array<{
      id: string;
      type: string;
      title: string;
      message: string;
      link: string;
      isRead: boolean;
      createdAt: string;
    }>
  >([]);

  const fetchNotifications = () => {
    fetch("/api/notifications")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setUnreadCount(data.unreadCount ?? 0);
          setNotifications(data.notifications || []);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const handleMarkAllRead = async () => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      if (res.ok) {
        setUnreadCount(0);
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      }
    } catch {
      toast.error("Failed to mark notifications read");
    }
  };

  const handleNotificationClick = async (n: {
    id: string;
    link: string;
    isRead: boolean;
  }) => {
    if (!n.isRead) {
      fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id }),
      }).catch(() => {});
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
      );
    }
    setNotifOpen(false);
    setMobileOpen(false);
    if (n.link) router.push(n.link);
  };

  useEffect(() => {
    fetch("/api/employee/presence")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.presenceStatus) setPresence(data.presenceStatus);
      })
      .catch(() => {});
  }, []);

  const handlePresenceChange = async (newStatus: string) => {
    setPresence(newStatus);
    try {
      const res = await fetch("/api/employee/presence", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presenceStatus: newStatus }),
      });
      if (res.ok) {
        toast.success(`Status set to ${newStatus}`);
      }
    } catch {
      toast.error("Failed to update status");
    }
  };

  const presenceDotColor = (status: string) => {
    switch (status) {
      case "Available":
        return "bg-emerald-500";
      case "In Focus":
        return "bg-violet-500";
      case "In a Meeting":
        return "bg-blue-500";
      case "On Break":
        return "bg-amber-500";
      default:
        return "bg-slate-400";
    }
  };

  useEffect(() => {
    if (!userName) {
      fetch("/api/auth/me")
        .then((res) => res.json())
        .then((data) => {
          if (data.user) {
            setUser({ name: data.user.name, email: data.user.email });
          }
        })
        .catch(() => {});
    }
  }, [userName]);

  // WFH Heartbeat: keep employee lastActiveAt updated every 5 minutes
  useEffect(() => {
    if (role !== "EMPLOYEE") return;
    const ping = () => {
      fetch("/api/employee/attendance/heartbeat", { method: "POST" }).catch(() => {});
    };
    ping();
    const interval = setInterval(ping, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [role]);

  const workspaceLinks = [
    { label: "Projects", href: "/projects", icon: FolderKanban },
    { label: "Board", href: "/board", icon: Columns3 },
    { label: "Backlog", href: "/backlog", icon: ListChecks },
    { label: "Reports", href: "/reports", icon: BarChart3 },
  ];

  const adminLinks = [
    { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
    { label: "Employees", href: "/admin/employees", icon: Users },
    { label: "Tasks", href: "/admin/tasks", icon: CheckSquare },
    { label: "EOD Reports", href: "/admin/eod", icon: FileText },
    { label: "HR & Attendance", href: "/admin/attendance", icon: Clock },
    { label: "Calendar", href: "/admin/calendar", icon: Calendar },
  ];

  const employeeLinks = [
    { label: "My Dashboard", href: "/employee/dashboard", icon: LayoutDashboard },
    { label: "My Tasks", href: "/employee/tasks", icon: CheckSquare },
    { label: "Submit EOD", href: "/employee/eod", icon: FilePlus },
    { label: "EOD History", href: "/employee/history", icon: History },
    { label: "Attendance", href: "/employee/attendance", icon: Clock },
    { label: "My Calendar", href: "/employee/calendar", icon: Calendar },
  ];

  const links = role === "ADMIN" ? adminLinks : employeeLinks;

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        toast.success("Logged out successfully");
        router.push("/login");
        router.refresh();
      }
    } catch {
      toast.error("Failed to log out");
    }
  };

  const navContent = (
    <div className="flex h-full min-h-0 flex-col p-4">
      {/* App Branding & Role Pill (Pinned Top) */}
      <div className="shrink-0">
        <div className="flex items-center justify-between gap-2 px-2 py-3 border-b border-slate-200">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25 ring-1 ring-indigo-500/20">
              <CheckSquare className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-extrabold text-slate-900 leading-tight truncate tracking-tight">
                TaskPulse
              </h1>
              <span className="text-[11px] font-medium text-slate-500">
                {role === "ADMIN" ? "Admin Workspace" : "Employee Portal"}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Notifications"
            className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>
        </div>

        {/* Role Pill & Live Presence */}
        <div className="mt-3 px-2 space-y-2">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
              role === "ADMIN"
                ? "bg-amber-100 text-amber-800 border border-amber-200"
                : "bg-blue-100 text-blue-800 border border-blue-200"
            }`}
          >
            {role === "ADMIN" ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <UserIcon className="h-3.5 w-3.5" />
            )}
            {role} ACCOUNT
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${presenceDotColor(
                presence
              )}`}
            />
            <select
              value={presence}
              onChange={(e) => handlePresenceChange(e.target.value)}
              aria-label="Live Presence Status"
              className="w-full bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="Available">Available</option>
              <option value="In Focus">In Focus (Deep Work)</option>
              <option value="In a Meeting">In a Meeting</option>
              <option value="On Break">On Break</option>
              <option value="Offline">Offline</option>
            </select>
          </div>
        </div>
      </div>

      {/* Scrollable Navigation Links */}
      <nav className="mt-4 flex-1 min-h-0 overflow-y-auto pr-1 space-y-1.5">
        <p className="px-3.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Issue tracking
        </p>
        {workspaceLinks.map((link) => {
          const Icon = link.icon;
          const isActive =
            pathname === link.href || pathname.startsWith(link.href + "/");

          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                isActive
                  ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/20"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? "text-white" : "text-slate-400"}`} />
              <span>{link.label}</span>
            </Link>
          );
        })}

        <p className="px-3.5 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {role === "ADMIN" ? "Team" : "My work"}
        </p>
        {links.map((link) => {
          const Icon = link.icon;
          const isActive =
            pathname === link.href || pathname.startsWith(link.href + "/");

          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                isActive
                  ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/20"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`}
            >
              <Icon className={`h-4.5 w-4.5 ${isActive ? "text-white" : "text-slate-400"}`} />
              <span>{link.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* User Info & Logout (Pinned Bottom - Always Visible) */}
      <div className="shrink-0 border-t border-slate-200 pt-3 mt-2 space-y-2.5 bg-white">
        <div className="flex items-center gap-3 px-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700 font-bold text-sm">
            {user?.name ? user.name.charAt(0).toUpperCase() : "U"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800">
              {user?.name || "User"}
            </p>
            <p className="truncate text-xs text-slate-500">
              {user?.email || ""}
            </p>
          </div>
        </div>

        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-3 px-3.5 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200/80 bg-white/90 backdrop-blur-xl z-30">
        {navContent}
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-40 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 backdrop-blur-xl px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <CheckSquare className="h-5 w-5" />
          </div>
          <span className="font-bold text-slate-900 text-sm">
            Task & EOD Tracker
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Notifications"
            className="relative p-2 rounded-md text-slate-600 hover:bg-slate-100"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-md text-slate-600 hover:bg-slate-100"
            aria-label="Toggle Navigation"
          >
            {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </header>

      {/* Notifications Modal */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center sm:justify-end bg-slate-900/40 p-4 backdrop-blur-xs">
          <div
            className="fixed inset-0"
            onClick={() => setNotifOpen(false)}
          />
          <div className="relative z-10 mt-12 w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Notifications {unreadCount > 0 && `(${unreadCount})`}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  onClick={() => setNotifOpen(false)}
                  className="p-1 rounded text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  You&apos;re all caught up! No notifications yet.
                </div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => handleNotificationClick(n)}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start gap-3 ${
                      !n.isRead ? "bg-indigo-50/40" : ""
                    }`}
                  >
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        !n.isRead ? "bg-indigo-600" : "bg-transparent"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {n.title}
                        </p>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {new Date(n.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                        {n.message}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex h-full w-72 flex-col bg-white shadow-xl overflow-hidden">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}

