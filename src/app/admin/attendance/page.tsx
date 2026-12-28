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
} from "lucide-react";
import { toast } from "sonner";

interface DailySheetRow {
  employeeId: string;
  name: string;
  email: string;
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  hoursWorked: number;
  status: "Present" | "Leave" | "Absent" | "Not Checked In";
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
  hoursWorked: number;
  status: "Present" | "Leave" | "Absent";
  note: string;
}

interface AttendanceSummary {
  totalEmployees: number;
  presentCount: number;
  leaveCount: number;
  absentCount: number;
  notCheckedInCount: number;
  totalHours: number;
}

export default function AdminAttendancePage() {
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [employeeFilter, setEmployeeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [employees, setEmployees] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [dailySheet, setDailySheet] = useState<DailySheetRow[]>([]);
  const [recentLogs, setRecentLogs] = useState<RecentLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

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

  useEffect(() => {
    fetchAttendance();
  }, [selectedDate, employeeFilter, statusFilter]);

  const handleMarkStatus = async (
    row: DailySheetRow,
    newStatus: "Present" | "Leave" | "Absent"
  ) => {
    try {
      setUpdatingId(row.employeeId);
      const res = await fetch("/api/admin/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: row.employeeId,
          date: row.date,
          status: newStatus,
          checkInTime: newStatus === "Present" ? row.checkInTime || "09:30" : null,
          checkOutTime: newStatus === "Present" ? row.checkOutTime : null,
          note:
            newStatus === "Leave"
              ? "Marked Leave by Admin/HR"
              : newStatus === "Absent"
              ? "Marked Absent by Admin/HR"
              : "Marked Present by Admin/HR",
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

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Present":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "Leave":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "Absent":
        return "bg-rose-100 text-rose-800 border-rose-200";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            HR & Team Attendance
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track employee check-in/out times, hours worked, and automatic leave status.
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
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
            <option value="Leave">Leave</option>
            <option value="Absent">Absent</option>
            <option value="Not Checked In">Not Checked In</option>
          </select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Total Team</span>
            <Users className="h-5 w-5 text-indigo-600" />
          </div>
          <p className="text-3xl font-extrabold text-slate-900 mt-3">
            {summary?.totalEmployees ?? 0}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Present</span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="text-3xl font-extrabold text-emerald-600 mt-3">
            {summary?.presentCount ?? 0}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">On Leave / Pending</span>
            <CalendarOff className="h-5 w-5 text-amber-600" />
          </div>
          <p className="text-3xl font-extrabold text-amber-600 mt-3">
            {(summary?.leaveCount ?? 0) + (summary?.notCheckedInCount ?? 0)}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {summary?.leaveCount ?? 0} leave, {summary?.notCheckedInCount ?? 0} not checked in
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Total Hours</span>
            <Clock className="h-5 w-5 text-blue-600" />
          </div>
          <p className="text-3xl font-extrabold text-blue-600 mt-3">
            {summary?.totalHours ?? 0}h
          </p>
        </div>
      </div>

      {/* Daily Attendance Sheet */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Daily Attendance Sheet ({selectedDate || "Today"})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Employees who do not check in for a full day are automatically marked as Leave for past dates.
            </p>
          </div>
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
                  <th className="px-6 py-3.5">Employee</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Check-In</th>
                  <th className="px-6 py-3.5">Check-Out</th>
                  <th className="px-6 py-3.5">Hours Worked</th>
                  <th className="px-6 py-3.5">Note</th>
                  <th className="px-6 py-3.5 text-right">HR Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {dailySheet.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-slate-50/80">
                    <td className="px-6 py-4">
                      <p className="font-semibold text-slate-900">{row.name}</p>
                      <p className="text-xs text-slate-500">{row.email}</p>
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadge(
                          row.status
                        )}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-slate-700 font-medium">
                      {row.checkInTime || "—"}
                    </td>
                    <td className="px-6 py-4 text-slate-700 font-medium">
                      {row.checkOutTime || "—"}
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
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            Recent Attendance Logs
          </h2>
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
                <th className="px-6 py-3.5">Hours</th>
                <th className="px-6 py-3.5">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recentLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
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
                    <td className="px-6 py-3.5 text-slate-700">{log.checkOutTime || "—"}</td>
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
    </div>
  );
}
