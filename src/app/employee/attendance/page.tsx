"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  CalendarOff,
  Loader2,
  Info,
} from "lucide-react";
import { toast } from "sonner";

interface AttendanceRecord {
  id: string;
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  status: "Present" | "Leave" | "Absent";
  hoursWorked: number;
  note: string;
}

export default function EmployeeAttendancePage() {
  const [today, setToday] = useState<string>("");
  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const fetchAttendance = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      const res = await fetch(`/api/employee/attendance?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setToday(data.today || "");
        setTodayRecord(data.todayRecord || null);
        setRecords(data.records || []);
      } else {
        toast.error(data.error || "Failed to load attendance");
      }
    } catch {
      toast.error("Network error loading attendance");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAttendance();
  }, [statusFilter]);

  const handleAction = async (action: "checkin" | "checkout" | "leave") => {
    try {
      setSubmitting(true);
      const res = await fetch("/api/employee/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Attendance updated");
        setNote("");
        fetchAttendance();
      } else {
        toast.error(data.error || "Action failed");
      }
    } catch {
      toast.error("Network error updating attendance");
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    if (!y || !m || !d) return dateStr;
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Present":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "Leave":
        return "bg-amber-100 text-amber-800 border-amber-200";
      default:
        return "bg-rose-100 text-rose-800 border-rose-200";
    }
  };

  const isCheckedIn = Boolean(todayRecord?.checkInTime && !todayRecord?.checkOutTime);
  const isCheckedOut = Boolean(todayRecord?.checkInTime && todayRecord?.checkOutTime);
  const isOnLeave = todayRecord?.status === "Leave";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          My Attendance & Work Hours
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Check-in is recorded automatically when you log in, and check-out when you log out.
        </p>
      </div>

      {/* Today's Status Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Today ({today ? formatDate(today) : "..."})
              </span>
              {todayRecord && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadge(
                    todayRecord.status
                  )}`}
                >
                  {todayRecord.status}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-6 pt-2">
              <div>
                <p className="text-xs text-slate-500">Check-In</p>
                <p className="text-lg font-bold text-slate-900">
                  {todayRecord?.checkInTime || "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Check-Out</p>
                <p className="text-lg font-bold text-slate-900">
                  {todayRecord?.checkOutTime || "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Hours Worked</p>
                <p className="text-lg font-bold text-indigo-600">
                  {todayRecord?.hoursWorked ? `${todayRecord.hoursWorked} hrs` : "—"}
                </p>
              </div>
            </div>
          </div>

          {/* Action Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note / leave reason..."
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {!isCheckedIn && !isCheckedOut && !isOnLeave && (
              <button
                onClick={() => handleAction("checkin")}
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" />
                Check In
              </button>
            )}
            {isCheckedIn && (
              <button
                onClick={() => handleAction("checkout")}
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-500 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                Check Out
              </button>
            )}
            {!isCheckedOut && !isOnLeave && (
              <button
                onClick={() => handleAction("leave")}
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold hover:bg-amber-100 disabled:opacity-50"
              >
                <CalendarOff className="h-4 w-4" />
                Mark Leave
              </button>
            )}
            {isCheckedOut && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-2 rounded-xl border border-emerald-200">
                <CheckCircle2 className="h-4 w-4" />
                Shift Completed
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Attendance History Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              Attendance History
            </h2>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-3 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Status</option>
            <option value="Present">Present</option>
            <option value="Leave">Leave</option>
            <option value="Absent">Absent</option>
          </select>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-500 text-sm flex items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            Loading attendance history...
          </div>
        ) : records.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-sm">
            <Info className="h-6 w-6 mx-auto mb-2 text-slate-400" />
            No attendance records found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="px-6 py-3.5">Date</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Check-In</th>
                  <th className="px-6 py-3.5">Check-Out</th>
                  <th className="px-6 py-3.5">Hours Worked</th>
                  <th className="px-6 py-3.5">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {records.map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50/80">
                    <td className="px-6 py-4 font-medium text-slate-900">
                      {formatDate(record.date)}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadge(
                          record.status
                        )}`}
                      >
                        {record.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-slate-700">
                      {record.checkInTime || "—"}
                    </td>
                    <td className="px-6 py-4 text-slate-700">
                      {record.checkOutTime || "—"}
                    </td>
                    <td className="px-6 py-4 font-semibold text-slate-900">
                      {record.hoursWorked > 0 ? `${record.hoursWorked} hrs` : "—"}
                    </td>
                    <td className="px-6 py-4 text-slate-500 text-xs">
                      {record.note || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
