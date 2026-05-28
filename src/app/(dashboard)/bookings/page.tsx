"use client";

import { useEffect, useState, useMemo } from "react";
import { toast } from "sonner";
import {
  Calendar,
  Clock,
  Search,
  Filter,
  RefreshCw,
  Eye,
  Edit2,
  Trash2,
  Phone,
  User,
  CheckCircle2,
  XCircle,
  AlertCircle,
  HelpCircle,
  X,
  ChevronRight,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface Booking {
  id: string;
  flow_id: string;
  flow_name: string;
  contact_id: string | null;
  patient_name: string;
  phone_number: string;
  appointment_date: string;
  appointment_time: string;
  status: "Confirmed" | "Pending" | "Completed" | "Cancelled" | string;
  flow_run_status: string;
  created_at: string;
  vars: Record<string, unknown>;
}

// Utility to parse booking date and time strings into a comparable JS Date object
function parseBookingDateTime(dateStr: string, timeStr: string): Date {
  try {
    if (!dateStr) return new Date(0); // far past
    
    // Normalise separators (replace dashes/slashes with spaces)
    let cleanDate = dateStr.replace(/[-/]/g, ' ').trim();
    let cleanTime = (timeStr || '12:00 AM').trim();
    
    // Attempt standard parse first
    let parsed = new Date(Date.parse(`${cleanDate} ${cleanTime}`));
    if (!isNaN(parsed.getTime())) {
      return parsed;
    }
    
    // Custom manual parsing for formats like "25 May 2026"
    const parts = cleanDate.split(/\s+/);
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const monthStr = parts[1].toLowerCase();
      const year = parseInt(parts[2], 10);
      
      const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
      let month = months.findIndex(m => monthStr.startsWith(m));
      if (month === -1) {
        month = parseInt(monthStr, 10) - 1;
      }
      
      // Parse time components "4:30 PM"
      const timeParts = cleanTime.match(/(\d+):(\d+)\s*(am|pm)/i);
      if (timeParts) {
        let hrs = parseInt(timeParts[1], 10);
        const mins = parseInt(timeParts[2], 10);
        const ampm = timeParts[3].toLowerCase();
        if (ampm === "pm" && hrs < 12) hrs += 12;
        if (ampm === "am" && hrs === 12) hrs = 0;
        
        return new Date(year, month, day, hrs, mins);
      }
      
      return new Date(year, month, day);
    }
  } catch (e) {
    // Fail silently
  }
  return new Date(); // fallback
}

// Helper to determine if date is "Today"
function isToday(parsedDate: Date): boolean {
  const today = new Date();
  return (
    parsedDate.getDate() === today.getDate() &&
    parsedDate.getMonth() === today.getMonth() &&
    parsedDate.getFullYear() === today.getFullYear()
  );
}

export default function BookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeTab, setActiveTab] = useState<"today" | "upcoming" | "previous">("today");

  // Modals state
  const [viewBooking, setViewBooking] = useState<Booking | null>(null);
  const [editBooking, setEditBooking] = useState<Booking | null>(null);
  const [cancelBooking, setCancelBooking] = useState<Booking | null>(null);

  // Edit fields
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editStatus, setEditStatus] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Cancel action state
  const [cancelling, setCancelling] = useState(false);

  // Fetch bookings
  const fetchBookings = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/bookings");
      if (!res.ok) throw new Error("Failed to load bookings");
      const data = await res.json();
      setBookings(data.bookings || []);
    } catch (err) {
      console.error(err);
      toast.error("Could not synchronize bookings");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Initial load + poll every 8 seconds
  useEffect(() => {
    fetchBookings();

    const interval = setInterval(() => {
      fetchBookings(true);
    }, 8000);

    return () => clearInterval(interval);
  }, []);

  // Set edit field values when edit modal opens
  useEffect(() => {
    if (editBooking) {
      setEditName(editBooking.patient_name);
      setEditPhone(editBooking.phone_number);
      setEditDate(editBooking.appointment_date);
      setEditTime(editBooking.appointment_time);
      setEditStatus(editBooking.status);
    }
  }, [editBooking]);

  // Categorize and sort bookings dynamically based on current time
  const categorizedBookings = useMemo(() => {
    const now = new Date();
    
    // Reset hours for date-only comparison
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const result = {
      today: [] as Booking[],
      upcoming: [] as Booking[],
      previous: [] as Booking[],
    };

    bookings.forEach((booking) => {
      const parsedDate = parseBookingDateTime(booking.appointment_date, booking.appointment_time);
      const isPast = parsedDate < now;
      const isDayToday = isToday(parsedDate);
      const isFuture = parsedDate > endOfToday;

      // Status-based categorization override
      // Completed and Cancelled automatically move to Previous section
      if (booking.status === "Completed" || booking.status === "Cancelled") {
        result.previous.push(booking);
      } else if (isPast && booking.status === "Confirmed") {
        // Automatically categorize past confirmed appointments as previous/completed
        result.previous.push({ ...booking, status: "Completed" });
      } else if (isPast) {
        // Any past pending or other is also previous
        result.previous.push(booking);
      } else if (isDayToday) {
        result.today.push(booking);
      } else if (isFuture) {
        result.upcoming.push(booking);
      } else {
        result.previous.push(booking);
      }
    });

    // --- SORTING ---
    // Today's: Chronological order by time
    result.today.sort((a, b) => {
      const dateA = parseBookingDateTime(a.appointment_date, a.appointment_time);
      const dateB = parseBookingDateTime(b.appointment_date, b.appointment_time);
      return dateA.getTime() - dateB.getTime();
    });

    // Upcoming: Sorted date-wise then time-wise
    result.upcoming.sort((a, b) => {
      const dateA = parseBookingDateTime(a.appointment_date, a.appointment_time);
      const dateB = parseBookingDateTime(b.appointment_date, b.appointment_time);
      return dateA.getTime() - dateB.getTime();
    });

    // Previous: Sorted reverse-chronologically (newest at top)
    result.previous.sort((a, b) => {
      const dateA = parseBookingDateTime(a.appointment_date, a.appointment_time);
      const dateB = parseBookingDateTime(b.appointment_date, b.appointment_time);
      return dateB.getTime() - dateA.getTime();
    });

    return result;
  }, [bookings]);

  // Handle Search & Filter over active tab
  const activeBookingsList = useMemo(() => {
    const list = categorizedBookings[activeTab];
    return list.filter((b) => {
      // Search filter
      const matchesSearch =
        b.patient_name.toLowerCase().includes(search.toLowerCase()) ||
        b.phone_number.includes(search);
      
      // Status filter
      const matchesStatus =
        statusFilter === "all" ||
        b.status.toLowerCase() === statusFilter.toLowerCase();

      return matchesSearch && matchesStatus;
    });
  }, [categorizedBookings, activeTab, search, statusFilter]);

  // API calls
  const handleUpdateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBooking) return;
    setSavingEdit(true);

    try {
      const res = await fetch(`/api/bookings/${editBooking.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name: editName,
          phone_number: editPhone,
          appointment_date: editDate,
          appointment_time: editTime,
          status: editStatus,
        }),
      });

      if (!res.ok) throw new Error("Update failed");
      
      toast.success("Booking updated successfully");
      setEditBooking(null);
      fetchBookings(true);
    } catch (err) {
      console.error(err);
      toast.error("Could not update booking details");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!cancelBooking) return;
    setCancelling(true);

    try {
      const res = await fetch(`/api/bookings/${cancelBooking.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "Cancelled" }),
      });

      if (!res.ok) throw new Error("Cancellation failed");

      toast.success("Booking cancelled successfully");
      setCancelBooking(null);
      fetchBookings(true);
    } catch (err) {
      console.error(err);
      toast.error("Could not cancel booking");
    } finally {
      setCancelling(false);
    }
  };

  // Status Style Helper
  const getStatusStyle = (status: string) => {
    switch (status) {
      case "Confirmed":
        return "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
      case "Completed":
        return "border-sky-500/30 bg-sky-500/10 text-sky-400";
      case "Pending":
        return "border-amber-500/30 bg-amber-500/10 text-amber-400";
      case "Cancelled":
        return "border-rose-500/30 bg-rose-500/10 text-rose-400";
      default:
        return "border-slate-500/30 bg-slate-500/10 text-slate-400";
    }
  };

  if (loading) {
    return (
      <div className="flex h-[75vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-slate-400">Loading appointments panel...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header section */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Calendar className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Bookings</h1>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Monitor patient details, manage schedules, and review automated appointments.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchBookings()}
            disabled={refreshing}
            className="border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Sync Flow Data
          </Button>
        </div>
      </header>

      {/* Analytics Card Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <button
          onClick={() => setActiveTab("today")}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition-all ${
            activeTab === "today"
              ? "border-primary bg-primary/5 shadow-md shadow-primary/5"
              : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900"
          }`}
        >
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Today's Bookings</p>
            <p className="text-2xl font-bold text-white">{categorizedBookings.today.length}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400">
            <Clock className="h-5 w-5" />
          </div>
        </button>

        <button
          onClick={() => setActiveTab("upcoming")}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition-all ${
            activeTab === "upcoming"
              ? "border-primary bg-primary/5 shadow-md shadow-primary/5"
              : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900"
          }`}
        >
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Upcoming Bookings</p>
            <p className="text-2xl font-bold text-white">{categorizedBookings.upcoming.length}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
            <Calendar className="h-5 w-5" />
          </div>
        </button>

        <button
          onClick={() => setActiveTab("previous")}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition-all ${
            activeTab === "previous"
              ? "border-primary bg-primary/5 shadow-md shadow-primary/5"
              : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900"
          }`}
        >
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Previous Bookings</p>
            <p className="text-2xl font-bold text-white">{categorizedBookings.previous.length}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-500/10 text-slate-400">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </button>
      </div>

      {/* Main panel card */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 sm:p-6">
        {/* Controls: search and status filter */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
            <Input
              type="text"
              placeholder="Search by Patient Name or Phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="border-slate-800 bg-slate-950 pl-10 text-slate-100 placeholder:text-slate-500 focus-visible:ring-primary"
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Filter className="h-3.5 w-3.5" />
              <span>Filter Status:</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {["all", "Confirmed", "Pending", "Completed", "Cancelled"].map((status) => (
                <button
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium border transition-colors ${
                    statusFilter === status
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {status === "all" ? "All Statuses" : status}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bookings Display */}
        <div className="mt-6">
          {activeBookingsList.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800/50 text-slate-500">
                <Calendar className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-white">No matching bookings</h3>
              <p className="mt-1 max-w-xs text-xs text-slate-400 leading-normal">
                {search || statusFilter !== "all"
                  ? "Try adjusting your search criteria or resetting filters."
                  : `There are currently no appointments registered under the ${activeTab} category.`}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden overflow-x-auto rounded-lg border border-slate-800/80 bg-slate-950 lg:block">
                <table className="w-full border-collapse text-left text-sm text-slate-300">
                  <thead className="bg-slate-900/60 text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-6 py-3.5">Patient Details</th>
                      <th className="px-6 py-3.5">Appointment Schedule</th>
                      <th className="px-6 py-3.5">Booking Status</th>
                      <th className="px-6 py-3.5">Created At</th>
                      <th className="px-6 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {activeBookingsList.map((booking) => (
                      <tr key={booking.id} className="hover:bg-slate-900/20 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-medium text-xs">
                              {booking.patient_name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-semibold text-white">{booking.patient_name}</p>
                              <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                                <Phone className="h-3 w-3 text-slate-500" />
                                {booking.phone_number}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-xs text-slate-200">
                              <Calendar className="h-3.5 w-3.5 text-primary" />
                              <span>{booking.appointment_date}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-400">
                              <Clock className="h-3.5 w-3.5 text-slate-500" />
                              <span>{booking.appointment_time}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <Badge variant="outline" className={`gap-1 font-medium capitalize text-[10px] ${getStatusStyle(booking.status)}`}>
                            {booking.status}
                          </Badge>
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-500">
                          {new Date(booking.created_at).toLocaleDateString(undefined, {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              title="View Details"
                              onClick={() => setViewBooking(booking)}
                              className="h-8 w-8 text-slate-400 hover:text-white hover:bg-slate-800"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Edit Booking"
                              onClick={() => setEditBooking(booking)}
                              className="h-8 w-8 text-slate-400 hover:text-white hover:bg-slate-800"
                            >
                              <Edit2 className="h-4 w-4" />
                            </Button>
                            {booking.status !== "Cancelled" && booking.status !== "Completed" && (
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Cancel Booking"
                                onClick={() => setCancelBooking(booking)}
                                className="h-8 w-8 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card Grid View */}
              <div className="grid grid-cols-1 gap-4 lg:hidden">
                {activeBookingsList.map((booking) => (
                  <div
                    key={booking.id}
                    className="rounded-lg border border-slate-800 bg-slate-950 p-4 space-y-4 hover:border-slate-700 transition-colors"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary font-medium text-sm">
                          {booking.patient_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="font-semibold text-white">{booking.patient_name}</h4>
                          <p className="text-xs text-slate-400 mt-0.5">{booking.phone_number}</p>
                        </div>
                      </div>
                      <Badge variant="outline" className={`text-[9px] capitalize ${getStatusStyle(booking.status)}`}>
                        {booking.status}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 border-t border-slate-900 pt-3 text-xs">
                      <div>
                        <p className="text-slate-500 uppercase tracking-wider text-[9px]">Date</p>
                        <p className="font-medium text-slate-300 mt-0.5">{booking.appointment_date}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 uppercase tracking-wider text-[9px]">Time</p>
                        <p className="font-medium text-slate-300 mt-0.5">{booking.appointment_time}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 border-t border-slate-900 pt-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setViewBooking(booking)}
                        className="h-8 text-xs text-slate-400 hover:text-white hover:bg-slate-800 px-2"
                      >
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        Details
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditBooking(booking)}
                        className="h-8 text-xs text-slate-400 hover:text-white hover:bg-slate-800 px-2"
                      >
                        <Edit2 className="mr-1.5 h-3.5 w-3.5" />
                        Edit
                      </Button>
                      {booking.status !== "Cancelled" && booking.status !== "Completed" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setCancelBooking(booking)}
                          className="h-8 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 px-2"
                        >
                          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                          Cancel
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* --- OVERLAY MODALS --- */}

      {/* 1. View Details Modal */}
      {viewBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setViewBooking(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>

            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Eye className="h-5 w-5 text-primary" />
              Appointment Details
            </h3>
            <p className="text-xs text-slate-400 mt-1">Audit log and complete conversation state</p>

            <div className="mt-6 space-y-4">
              <div className="rounded-lg bg-slate-950 p-4 border border-slate-800/60 space-y-3">
                <div className="flex justify-between items-center pb-2 border-b border-slate-900">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">Patient Name</span>
                  <span className="text-sm font-semibold text-white">{viewBooking.patient_name}</span>
                </div>
                <div className="flex justify-between items-center pb-2 border-b border-slate-900">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">Phone Number</span>
                  <span className="text-sm font-medium text-white">{viewBooking.phone_number}</span>
                </div>
                <div className="flex justify-between items-center pb-2 border-b border-slate-900">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">Appointment Date</span>
                  <span className="text-sm font-medium text-white">{viewBooking.appointment_date}</span>
                </div>
                <div className="flex justify-between items-center pb-2 border-b border-slate-900">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">Appointment Time</span>
                  <span className="text-sm font-medium text-white">{viewBooking.appointment_time}</span>
                </div>
                <div className="flex justify-between items-center pb-2 border-b border-slate-900">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">System Status</span>
                  <Badge variant="outline" className={`capitalize text-[9px] ${getStatusStyle(viewBooking.status)}`}>
                    {viewBooking.status}
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">Trigger Flow</span>
                  <span className="text-xs font-mono text-slate-300">{viewBooking.flow_name}</span>
                </div>
              </div>

              {/* Chatbot Variables block */}
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Flow Run State Variables</p>
                <div className="rounded-lg bg-slate-950 p-3 border border-slate-800/60 font-mono text-xs text-emerald-400 overflow-x-auto">
                  <pre>{JSON.stringify(viewBooking.vars, null, 2)}</pre>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <Button onClick={() => setViewBooking(null)} className="bg-primary hover:bg-primary/90 text-white font-medium">
                Close View
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Edit Booking Modal */}
      {editBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setEditBooking(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>

            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Edit2 className="h-5 w-5 text-primary" />
              Edit Appointment
            </h3>
            <p className="text-xs text-slate-400 mt-1">Modify patient registration details and status</p>

            <form onSubmit={handleUpdateBooking} className="mt-5 space-y-4">
              <div className="space-y-1">
                <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Patient Name</label>
                <Input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="border-slate-800 bg-slate-950 text-white focus-visible:ring-primary"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Phone Number</label>
                <Input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="border-slate-800 bg-slate-950 text-white focus-visible:ring-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Date</label>
                  <Input
                    type="text"
                    required
                    placeholder="e.g. 25 May 2026"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="border-slate-800 bg-slate-950 text-white focus-visible:ring-primary"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Time</label>
                  <Input
                    type="text"
                    required
                    placeholder="e.g. 4:30 PM"
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                    className="border-slate-800 bg-slate-950 text-white focus-visible:ring-primary"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Booking Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                >
                  <option value="Pending">Pending</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div className="mt-6 flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setEditBooking(null)}
                  className="text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingEdit}
                  className="bg-primary hover:bg-primary/90 text-white font-medium"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Cancel Booking Confirmation Modal */}
      {cancelBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="relative w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <h3 className="text-lg font-bold text-white flex items-center gap-2 text-rose-400">
              <AlertCircle className="h-5 w-5" />
              Cancel Appointment
            </h3>
            <p className="mt-3 text-sm text-slate-400 leading-normal">
              Are you sure you want to cancel the appointment for{" "}
              <strong className="text-white">{cancelBooking.patient_name}</strong>?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              This action will mark the booking as Cancelled and abort the active conversational flow run.
            </p>

            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => setCancelBooking(null)}
                className="text-slate-400 hover:text-white hover:bg-slate-800"
              >
                No, Keep
              </Button>
              <Button
                disabled={cancelling}
                onClick={handleCancelBooking}
                className="bg-rose-600 hover:bg-rose-500 text-white font-medium"
              >
                {cancelling ? "Processing..." : "Yes, Cancel Booking"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
