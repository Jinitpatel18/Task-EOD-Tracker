"use client";

import { useEffect, useState } from "react";
import {
  Users,
  CheckCircle2,
  CalendarOff,
  Clock,
  AlertCircle,
  Loader2,
  Calendar as CalendarIcon,
  Download,
  Coffee,
  Check,
  X,
} from "lucide-react";
import { toast } from "sonner";

interface DailySheetRow {
  employeeId: string;
  name: string;
  email: string;
  presenceStatus: string;
  presenceNote: string;
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  breakMinutes: number;
  isOnBreak: boolean;
  autoCheckedOut: boolean;
  hoursWorked: number;
  status: "Present" | "Half Day" | "Leave" | "Absent" | "Not Checked In" | "Weekend";
  note: string;
}

interface RecentLogRow {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  breakMinutes: number;
  isOnBreak: boolean;
  autoCheckedOut: boolean;
  hoursWorked: number;
  status: "Present" | "Half Day" | "Leave" | "Absent";
  note: string;
}

interface AttendanceSummary {
  totalEmployees: number;
  presentCount: number;
  halfDayCount: number;
  leaveCount: number;
  absentCount: number;
  notCheckedInCount: number;
  totalHours: number;
}

interface AdminLeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
  adminComment: string;
  reviewedBy: string | null;
}

function escapeCsv(val: string | number | null | undefined): string {
  const str = val == null ? "" : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AdminAttendancePage() {
  const [activeTab, setActiveTab] = useState<"attendance" | "leaves">("attendance");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [isWeekend, setIsWeekend] = useState<boolean>(false);
  const [employeeFilter, setEmployeeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [employees, setEmployees] = useState<
    Array<{ id: string; name: string; email: string }>
  >([]);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [dailySheet, setDailySheet] = useState<DailySheetRow[]>([]);
  const [recentLogs, setRecentLogs] = useState<RecentLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Leave Requests state
  const [leaveRequests, setLeaveRequests] = useState<AdminLeaveRequest[]>([]);
  const [pendingLeaveCount, setPendingLeaveCount] = useState<number>(0);
  const [leaveStatusFilter, setLeaveStatusFilter] = useState<string>("all");
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const fetchAttendance = async (dateOverride?: string) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      const targetDate = dateOverride ?? selectedDate;
      if (targetDate) params.set("date", targetDate);
      if (employeeFilter !== "all") params.set("employeeId", employeeFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);

      const res = await fetch(`/api/admin/attendance?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        if (!selectedDate && data.selectedDate) {
          setSelectedDate(data.selectedDate);
        }
        setIsWeekend(Boolean(data.isWeekend));
        setSummary(data.summary);
        setEmployees(data.employees || []);
        setDailySheet(data.dailySheet || []);
        setRecentLogs(data.recentLogs || []);
      } else {
        toast.error(data.error || "Failed to load HR attendance");
      }
    } catch {
      toast.error("Network error loading attendance");
    } finally {
      setLoading(false);
    }
  };

  const fetchLeaves = async () => {
    try {
      const params = new URLSearchParams();
      if (leaveStatusFilter !== "all") params.set("status", leaveStatusFilter);
      if (employeeFilter !== "all") params.set("employeeId", employeeFilter);

      const res = await fetch(`/api/admin/leaves?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setLeaveRequests(data.requests || []);
        setPendingLeaveCount(data.pendingCount ?? 0);
      }
    } catch {
      console.error("Failed to fetch leave requests");
    }
  };

  useEffect(() => {
    fetchAttendance();
  }, [selectedDate, employeeFilter, statusFilter]);

  useEffect(() => {
    fetchLeaves();
  }, [leaveStatusFilter, employeeFilter]);

  const handleMarkStatus = async (
    row: DailySheetRow,
    newStatus: "Present" | "Half Day" | "Leave" | "Absent"
  ) => {
    try {
      setUpdatingId(row.employeeId);
      const isWork = newStatus === "Present" || newStatus === "Half Day";
      const res = await fetch("/api/admin/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: row.employeeId,
          date: row.date,
          status: newStatus,
          checkInTime: isWork ? row.checkInTime || "09:30" : null,
          checkOutTime: isWork ? row.checkOutTime : null,
          breakMinutes: isWork ? row.breakMinutes || 0 : 0,
          note: `Marked ${newStatus} by Admin/HR`,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`${row.name}: ${data.message}`);
        fetchAttendance();
      } else {
        toast.error(data.error || "Failed to update status");
      }
    } catch {
      toast.error("Network error updating attendance");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleReviewLeave = async (
    req: AdminLeaveRequest,
    action: "approve" | "reject"
  ) => {
    try {
      setReviewingId(req.id);
      const res = await fetch("/api/admin/leaves", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: req.id,
          action,
          adminComment:
            action === "approve" ? "Approved by HR" : "Rejected by HR",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`${req.employeeName}: ${data.message}`);
        fetchLeaves();
        fetchAttendance();
      } else {
        toast.error(data.error || "Failed to review leave");
      }
    } catch {
      toast.error("Network error reviewing leave");
    } finally {
      setReviewingId(null);
    }
  };

  const handleExportCsv = (mode: "daily" | "logs") => {
    const headers = [
      "Date",
      "Employee Name",
      "Email",
      "Status",
      "Check-In",
      "Check-Out",
      "Auto Check-Out",
      "Break (mins)",
      "Net Hours",
      "Note",
    ];

    const rows =
      mode === "daily"
        ? dailySheet.map((r) => [
            r.date,
            r.name,
            r.email,
            r.status,
            r.checkInTime || "",
            r.checkOutTime || "",
            r.autoCheckedOut ? "Yes" : "No",
            r.breakMinutes || 0,
            r.hoursWorked || 0,
            r.note || "",
          ])
        : recentLogs.map((l) => [
            l.date,
            l.employeeName,
            l.employeeEmail,
            l.status,
            l.checkInTime || "",
            l.checkOutTime || "",
            l.autoCheckedOut ? "Yes" : "No",
            l.breakMinutes || 0,
            l.hoursWorked || 0,
            l.note || "",
          ]);

    if (rows.length === 0) {
      toast.error("No records to export");
      return;
    }

    const csvContent =
      "\uFEFF" +
      [headers, ...rows]
        .map((row) => row.map((cell) => escapeCsv(cell)).join(","))
        .join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      mode === "daily"
        ? `attendance-${selectedDate || "today"}.csv`
        : `attendance-logs-${selectedDate || "recent"}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("CSV report downloaded");
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Present":
      case "Approved":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "Half Day":
        return "bg-sky-100 text-sky-800 border-sky-200";
      case "Leave":
      case "Pending":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "Absent":
      case "Rejected":
        return "bg-rose-100 text-rose-800 border-rose-200";
      case "Weekend":
        return "bg-purple-100 text-purple-800 border-purple-200";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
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
        return "bg-slate-300";
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pro-card p-6 bg-gradient-to-r from-white via-white to-indigo-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 mb-2">
            HR &amp; Live Presence
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            HR &amp; Team Attendance
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitor live WFH presence, check-in/out, breaks, net hours, and leave approvals.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100/90 border border-slate-200/80 p-1 self-start lg:self-auto">
          <button
            onClick={() => setActiveTab("attendance")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === "attendance"
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/20"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Daily Attendance
          </button>
          <button
            onClick={() => setActiveTab("leaves")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === "leaves"
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/20"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>Leave Requests</span>
            {pendingLeaveCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-500 text-white">
                {pendingLeaveCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === "attendance" ? (
        <>
          {/* Filters & Export */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-xs">
              <CalendarIcon className="h-4 w-4 text-slate-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-sm text-slate-700 focus:outline-none"
              />
            </div>

            <select
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="text-sm border border-slate-300 rounded-xl px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Employees</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-slate-300 rounded-xl px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Status</option>
              <option value="Present">Present</option>
              <option value="Half Day">Half Day</option>
              <option value="Leave">Leave</option>
              <option value="Absent">Absent</option>
              <option value="Not Checked In">Not Checked In</option>
            </select>

            <button
              onClick={() => handleExportCsv("daily")}
              className="ml-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-500 shadow-xs"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
          </div>

          {/* Weekend Notice */}
          {isWeekend && (
            <div className="p-4 rounded-2xl bg-purple-50 border border-purple-200 text-purple-900 text-xs flex items-center gap-2.5">
              <CalendarIcon className="h-4 w-4 text-purple-600 shrink-0" />
              <span>
                <strong>Weekend ({selectedDate}):</strong> Saturdays and Sundays are non-working days and are excluded from auto-leave marking.
              </span>
            </div>
          )}

          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pro-card-hover p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Team</span>
                <div className="p-2 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/20">
                  <Users className="h-4 w-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-slate-900 mt-3">
                {summary?.totalEmployees ?? 0}
              </p>
            </div>

            <div className="pro-card-hover p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Present / Half Day</span>
                <div className="p-2 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/20">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-emerald-600 mt-3">
                {(summary?.presentCount ?? 0) + (summary?.halfDayCount ?? 0)}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {summary?.presentCount ?? 0} full, {summary?.halfDayCount ?? 0} half day
              </p>
            </div>

            <div className="pro-card-hover p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">On Leave / Pending</span>
                <div className="p-2 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm shadow-amber-500/20">
                  <CalendarOff className="h-4 w-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-amber-600 mt-3">
                {(summary?.leaveCount ?? 0) + (summary?.notCheckedInCount ?? 0)}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {summary?.leaveCount ?? 0} leave, {summary?.notCheckedInCount ?? 0} not checked in
              </p>
            </div>

            <div className="pro-card-hover p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Net Team Hours</span>
                <div className="p-2 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm shadow-blue-500/20">
                  <Clock className="h-4 w-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-blue-600 mt-3">
                {summary?.totalHours ?? 0}h
              </p>
            </div>
          </div>

          {/* Daily Attendance Sheet */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                Daily Attendance & Live Presence ({selectedDate || "Today"})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Weekday missed check-ins are auto-marked Leave; &lt; 4 net hours is marked Half Day.
              </p>
            </div>

            {loading ? (
              <div className="p-12 text-center text-slate-500 text-sm flex items-center justify-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                Loading attendance sheet...
              </div>
            ) : dailySheet.length === 0 ? (
              <div className="p-12 text-center text-slate-500 text-sm">
                <AlertCircle className="h-6 w-6 mx-auto mb-2 text-slate-400" />
                No employees match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      <th className="px-6 py-3.5">Employee & Live Status</th>
                      <th className="px-6 py-3.5">Attendance</th>
                      <th className="px-6 py-3.5">Check-In</th>
                      <th className="px-6 py-3.5">Check-Out</th>
                      <th className="px-6 py-3.5">Break</th>
                      <th className="px-6 py-3.5">Net Hours</th>
                      <th className="px-6 py-3.5">Note</th>
                      <th className="px-6 py-3.5 text-right">HR Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {dailySheet.map((row) => (
                      <tr key={row.employeeId} className="hover:bg-slate-50/80">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${presenceDotColor(
                                row.presenceStatus
                              )}`}
                              title={row.presenceStatus}
                            />
                            <p className="font-semibold text-slate-900">{row.name}</p>
                            <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              {row.presenceStatus}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 ml-4.5">{row.email}</p>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadge(
                                row.status
                              )}`}
                            >
                              {row.status}
                            </span>
                            {row.isOnBreak && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                <Coffee className="h-3 w-3" /> Break
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-slate-700 font-medium">
                          {row.checkInTime || "—"}
                        </td>
                        <td className="px-6 py-4 text-slate-700 font-medium">
                          <span>{row.checkOutTime || "—"}</span>
                          {row.autoCheckedOut && (
                            <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              Auto
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-slate-600">
                          {row.breakMinutes > 0 ? `${row.breakMinutes}m` : "—"}
                        </td>
                        <td className="px-6 py-4 font-bold text-slate-900">
                          {row.hoursWorked > 0 ? `${row.hoursWorked} hrs` : "—"}
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-500 max-w-xs truncate">
                          {row.note || "—"}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {row.status !== "Present" && (
                              <button
                                onClick={() => handleMarkStatus(row, "Present")}
                                disabled={updatingId === row.employeeId}
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50"
                              >
                                Mark Present
                              </button>
                            )}
                            {row.status !== "Leave" && (
                              <button
                                onClick={() => handleMarkStatus(row, "Leave")}
                                disabled={updatingId === row.employeeId}
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 disabled:opacity-50"
                              >
                                Mark Leave
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Attendance Logs */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Recent Attendance Logs
              </h2>
              <button
                onClick={() => handleExportCsv("logs")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export Logs CSV
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    <th className="px-6 py-3.5">Date</th>
                    <th className="px-6 py-3.5">Employee</th>
                    <th className="px-6 py-3.5">Status</th>
                    <th className="px-6 py-3.5">Check-In</th>
                    <th className="px-6 py-3.5">Check-Out</th>
                    <th className="px-6 py-3.5">Break</th>
                    <th className="px-6 py-3.5">Net Hours</th>
                    <th className="px-6 py-3.5">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentLogs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                        No recent attendance logs found.
                      </td>
                    </tr>
                  ) : (
                    recentLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/80">
                        <td className="px-6 py-3.5 font-medium text-slate-900">{log.date}</td>
                        <td className="px-6 py-3.5 text-slate-800">{log.employeeName}</td>
                        <td className="px-6 py-3.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadge(
                              log.status
                            )}`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-slate-700">{log.checkInTime || "—"}</td>
                        <td className="px-6 py-3.5 text-slate-700">
                          <span>{log.checkOutTime || "—"}</span>
                          {log.autoCheckedOut && (
                            <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              Auto
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-slate-600">
                          {log.breakMinutes > 0 ? `${log.breakMinutes}m` : "—"}
                        </td>
                        <td className="px-6 py-3.5 font-semibold text-slate-900">
                          {log.hoursWorked > 0 ? `${log.hoursWorked} hrs` : "—"}
                        </td>
                        <td className="px-6 py-3.5 text-xs text-slate-500">{log.note || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Admin Leave Requests Approval Tab */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Employee Leave Requests
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Approving a leave request automatically marks those working days as Leave in Attendance.
              </p>
            </div>

            <select
              value={leaveStatusFilter}
              onChange={(e) => setLeaveStatusFilter(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg px-3 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Requests</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="px-6 py-3.5">Employee</th>
                  <th className="px-6 py-3.5">Dates</th>
                  <th className="px-6 py-3.5">Type</th>
                  <th className="px-6 py-3.5">Days</th>
                  <th className="px-6 py-3.5">Reason</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">HR Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {leaveRequests.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-slate-500">
                      No leave requests found.
                    </td>
                  </tr>
                ) : (
                  leaveRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/80">
                      <td className="px-6 py-4">
                        <p className="font-semibold text-slate-900">{req.employeeName}</p>
                        <p className="text-xs text-slate-500">{req.employeeEmail}</p>
                      </td>
                      <td className="px-6 py-4 font-medium text-slate-800 whitespace-nowrap">
                        {req.startDate === req.endDate
                          ? req.startDate
                          : `${req.startDate} → ${req.endDate}`}
                      </td>
                      <td className="px-6 py-4 text-slate-700">{req.leaveType}</td>
                      <td className="px-6 py-4 font-semibold text-slate-900">
                        {req.totalDays}d
                      </td>
                      <td className="px-6 py-4 text-xs text-slate-600 max-w-xs">
                        {req.reason}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadge(
                            req.status
                          )}`}
                        >
                          {req.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {req.status === "Pending" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleReviewLeave(req, "approve")}
                              disabled={reviewingId === req.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              onClick={() => handleReviewLeave(req, "reject")}
                              disabled={reviewingId === req.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {req.reviewedBy ? `By ${req.reviewedBy}` : "Reviewed"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
