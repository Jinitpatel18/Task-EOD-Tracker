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
  Coffee,
  Play,
  CalendarPlus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

interface AttendanceRecord {
  id: string;
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  status: "Present" | "Half Day" | "Leave" | "Absent";
  hoursWorked: number;
  breakMinutes: number;
  isOnBreak: boolean;
  autoCheckedOut: boolean;
  note: string;
}

interface LeaveBalanceItem {
  quota: number;
  used: number;
  remaining: number;
}

interface LeaveBalances {
  Casual: LeaveBalanceItem;
  Sick: LeaveBalanceItem;
  Earned: LeaveBalanceItem;
  UnpaidUsed: number;
}

interface LeaveRequestItem {
  id: string;
  leaveType: "Casual" | "Sick" | "Earned" | "Unpaid";
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
  adminComment: string;
  reviewedBy: string | null;
}

export default function EmployeeAttendancePage() {
  const [today, setToday] = useState<string>("");
  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Leave Requests state
  const [activeTab, setActiveTab] = useState<"attendance" | "leaves">("attendance");
  const [balances, setBalances] = useState<LeaveBalances | null>(null);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestItem[]>([]);
  const [leaveForm, setLeaveForm] = useState({
    leaveType: "Casual" as "Casual" | "Sick" | "Earned" | "Unpaid",
    startDate: "",
    endDate: "",
    reason: "",
  });
  const [submittingLeave, setSubmittingLeave] = useState(false);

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
        if (!leaveForm.startDate && data.today) {
          setLeaveForm((f) => ({ ...f, startDate: data.today, endDate: data.today }));
        }
      } else {
        toast.error(data.error || "Failed to load attendance");
      }
    } catch {
      toast.error("Network error loading attendance");
    } finally {
      setLoading(false);
    }
  };

  const fetchLeaves = async () => {
    try {
      const res = await fetch("/api/employee/leaves");
      const data = await res.json();
      if (res.ok) {
        setBalances(data.balances || null);
        setLeaveRequests(data.requests || []);
      }
    } catch {
      console.error("Failed to load leaves");
    }
  };

  useEffect(() => {
    fetchAttendance();
  }, [statusFilter]);

  useEffect(() => {
    fetchLeaves();
  }, []);

  const handleAction = async (
    action: "checkin" | "checkout" | "start_break" | "end_break" | "leave"
  ) => {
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

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.startDate || !leaveForm.endDate || !leaveForm.reason.trim()) {
      toast.error("Please fill all leave request fields");
      return;
    }
    try {
      setSubmittingLeave(true);
      const res = await fetch("/api/employee/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(leaveForm),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Leave request submitted");
        setLeaveForm((f) => ({ ...f, reason: "" }));
        fetchLeaves();
      } else {
        toast.error(data.error || "Failed to submit leave request");
      }
    } catch {
      toast.error("Network error submitting leave");
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleCancelLeave = async (id: string) => {
    try {
      const res = await fetch(`/api/employee/leaves?id=${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Cancelled leave request");
        fetchLeaves();
      } else {
        toast.error(data.error || "Failed to cancel");
      }
    } catch {
      toast.error("Network error cancelling leave");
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
      case "Approved":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "Half Day":
        return "bg-sky-100 text-sky-800 border-sky-200";
      case "Leave":
      case "Pending":
        return "bg-amber-100 text-amber-800 border-amber-200";
      default:
        return "bg-rose-100 text-rose-800 border-rose-200";
    }
  };

  const isCheckedIn = Boolean(todayRecord?.checkInTime && !todayRecord?.checkOutTime);
  const isCheckedOut = Boolean(todayRecord?.checkInTime && todayRecord?.checkOutTime);
  const isOnLeave = todayRecord?.status === "Leave";
  const isOnBreak = Boolean(todayRecord?.isOnBreak);

  return (
    <div className="space-y-6">
      <div className="pro-card p-6 bg-gradient-to-r from-white via-white to-indigo-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 mb-2">
            Time &amp; Leave Portal
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            My Attendance &amp; Leave Portal
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track check-in/out, breaks, net working hours, and submit planned leave requests.
          </p>
        </div>

        {/* Section Tabs */}
        <div className="inline-flex rounded-xl bg-slate-100/90 border border-slate-200/80 p-1">
          <button
            onClick={() => setActiveTab("attendance")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === "attendance"
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/20"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Attendance &amp; Hours
          </button>
          <button
            onClick={() => setActiveTab("leaves")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === "leaves"
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/20"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Leave Requests ({leaveRequests.filter((r) => r.status === "Pending").length} Pending)
          </button>
        </div>
      </div>

      {activeTab === "attendance" ? (
        <>
          {/* Today's Status Card */}
          <div className="pro-card p-6">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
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
                  {isOnBreak && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                      <Coffee className="h-3 w-3" /> On Break
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-2">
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
                    <p className="text-xs text-slate-500">Break</p>
                    <p className="text-lg font-bold text-amber-600">
                      {todayRecord?.breakMinutes ? `${todayRecord.breakMinutes}m` : "0m"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Net Hours</p>
                    <p className="text-lg font-bold text-indigo-600">
                      {todayRecord?.hoursWorked ? `${todayRecord.hoursWorked} hrs` : "—"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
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
                {isCheckedIn && !isOnBreak && (
                  <button
                    onClick={() => handleAction("start_break")}
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold hover:bg-amber-100 disabled:opacity-50"
                  >
                    <Coffee className="h-4 w-4" />
                    Start Break
                  </button>
                )}
                {isCheckedIn && isOnBreak && (
                  <button
                    onClick={() => handleAction("end_break")}
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" />
                    Resume Work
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
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-200 disabled:opacity-50"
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
                <option value="Half Day">Half Day</option>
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
                      <th className="px-6 py-3.5">Break</th>
                      <th className="px-6 py-3.5">Net Hours</th>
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
                          <span>{record.checkOutTime || "—"}</span>
                          {record.autoCheckedOut && (
                            <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              Auto
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-slate-600">
                          {record.breakMinutes > 0 ? `${record.breakMinutes}m` : "—"}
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
        </>
      ) : (
        /* Leave Requests Tab */
        <div className="space-y-6">
          {/* Leave Balances */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {(["Casual", "Sick", "Earned"] as const).map((type) => {
              const bal = balances?.[type];
              return (
                <div
                  key={type}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs"
                >
                  <p className="text-xs font-bold text-slate-500 uppercase">
                    {type} Leave Balance
                  </p>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-indigo-600">
                      {bal?.remaining ?? 0}
                    </span>
                    <span className="text-xs text-slate-500">
                      / {bal?.quota ?? 0} days left ({bal?.used ?? 0} used)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Apply for Leave Form */}
            <form
              onSubmit={handleApplyLeave}
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center gap-2">
                <CalendarPlus className="h-5 w-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Apply for Leave
                </h2>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Leave Type
                </label>
                <select
                  value={leaveForm.leaveType}
                  onChange={(e) =>
                    setLeaveForm({
                      ...leaveForm,
                      leaveType: e.target.value as any,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="Casual">Casual Leave</option>
                  <option value="Sick">Sick Leave</option>
                  <option value="Earned">Earned Leave</option>
                  <option value="Unpaid">Unpaid Leave</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={leaveForm.startDate}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, startDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    required
                    value={leaveForm.endDate}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, endDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Reason
                </label>
                <textarea
                  rows={3}
                  required
                  value={leaveForm.reason}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, reason: e.target.value })
                  }
                  placeholder="Briefly describe your leave reason..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={submittingLeave}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-500 disabled:opacity-50"
              >
                {submittingLeave ? "Submitting..." : "Submit Leave Request"}
              </button>
            </form>

            {/* My Leave Requests Table */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-5 border-b border-slate-200">
                <h2 className="text-base font-bold text-slate-900">
                  My Leave Requests
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      <th className="px-5 py-3">Dates</th>
                      <th className="px-5 py-3">Type</th>
                      <th className="px-5 py-3">Days</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Reason / HR Note</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {leaveRequests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                          No leave requests submitted yet.
                        </td>
                      </tr>
                    ) : (
                      leaveRequests.map((req) => (
                        <tr key={req.id} className="hover:bg-slate-50/80">
                          <td className="px-5 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                            {req.startDate === req.endDate
                              ? req.startDate
                              : `${req.startDate} → ${req.endDate}`}
                          </td>
                          <td className="px-5 py-3.5 text-slate-700">{req.leaveType}</td>
                          <td className="px-5 py-3.5 font-semibold text-slate-900">
                            {req.totalDays}d
                          </td>
                          <td className="px-5 py-3.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadge(
                                req.status
                              )}`}
                            >
                              {req.status}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600 max-w-xs">
                            <p className="truncate">{req.reason}</p>
                            {req.adminComment && (
                              <p className="text-[11px] text-indigo-600 mt-0.5">
                                HR: {req.adminComment}
                              </p>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            {req.status === "Pending" && (
                              <button
                                onClick={() => handleCancelLeave(req.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Cancel
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
