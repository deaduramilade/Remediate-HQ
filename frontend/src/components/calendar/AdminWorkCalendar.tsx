"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { fetchAdminCalendar, GrcApiError } from "@/lib/grc-client";
import type { AdminCalendarEventRead, AdminCalendarResponse } from "@/types/grc";

type CategoryFilter =
  | "all"
  | "work_session"
  | "evidence_due"
  | "capa_due"
  | "milestone";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function badgeClasses(cat: AdminCalendarEventRead["category"]): string {
  switch (cat) {
    case "work_session":
      return "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "capa_due":
      return "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300";
    case "evidence_expiry":
      return "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300";
    case "evidence_due":
      return "border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300";
    default:
      return "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-300";
  }
}

function dotColor(cat: AdminCalendarEventRead["category"]): string {
  switch (cat) {
    case "work_session":
      return "bg-emerald-500";
    case "capa_due":
      return "bg-rose-500";
    case "evidence_expiry":
      return "bg-amber-500";
    case "evidence_due":
      return "bg-sky-500";
    default:
      return "bg-slate-400";
  }
}

export function AdminWorkCalendar() {
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => {
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, "0");
    const d = String(today.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, [today]);

  const [cursor, setCursor] = useState({
    year: today.getFullYear(),
    month: today.getMonth() + 1,
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [filter, setFilter] = useState<CategoryFilter>("all");
  const [data, setData] = useState<AdminCalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminCalendar({
        year: cursor.year,
        month: cursor.month,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Failed to load calendar events."
      );
    } finally {
      setLoading(false);
    }
  }, [cursor.year, cursor.month]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  const filteredEvents = useMemo(() => {
    const list = data?.events ?? [];
    if (filter === "all") return list;
    if (filter === "evidence_due") {
      return list.filter(
        (e) => e.category === "evidence_due" || e.category === "evidence_expiry"
      );
    }
    return list.filter((e) => e.category === filter);
  }, [data, filter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, AdminCalendarEventRead[]>();
    for (const ev of filteredEvents) {
      const existing = map.get(ev.date) ?? [];
      existing.push(ev);
      map.set(ev.date, existing);
    }
    return map;
  }, [filteredEvents]);

  // Build calendar cells for cursor month
  const gridCells = useMemo(() => {
    const firstWeekday = new Date(cursor.year, cursor.month - 1, 1).getDay();
    const daysInMonth = new Date(cursor.year, cursor.month, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${cursor.year}-${String(cursor.month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ day: d, iso });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, iso: null });
    }
    return cells;
  }, [cursor.year, cursor.month]);

  function stepMonth(delta: number) {
    setCursor((prev) => {
      const dt = new Date(prev.year, prev.month - 1 + delta, 1);
      const next = { year: dt.getFullYear(), month: dt.getMonth() + 1 };
      setSelectedDate(`${next.year}-${String(next.month).padStart(2, "0")}-01`);
      return next;
    });
  }

  function jumpToToday() {
    setCursor({ year: today.getFullYear(), month: today.getMonth() + 1 });
    setSelectedDate(todayIso);
  }

  const dayEvents = eventsByDate.get(selectedDate) ?? [];

  return (
    <section className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-obsidian-900">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <CalendarIcon className="h-3.5 w-3.5" />
            Work &amp; Deadline Calendar
          </div>
          <h2 className="mt-0.5 text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
            {data?.month_label || `${cursor.year}-${String(cursor.month).padStart(2, "0")}`} ·{" "}
            {filteredEvents.length} Event(s)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5 text-xs dark:border-slate-700 dark:bg-obsidian-950">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              aria-label="Previous month"
              className="rounded-md p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-obsidian-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={jumpToToday}
              className="px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-200"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label="Next month"
              className="rounded-md p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-obsidian-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {(
          [
            ["all", "All Events"],
            ["work_session", "My Work Hours"],
            ["evidence_due", "Evidence & Expiry"],
            ["capa_due", "CAPA Deadlines"],
            ["milestone", "Milestones"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-2.5 py-1 font-mono transition ${
              filter === key
                ? "border-emerald-500/40 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300"
                : "border-[#E5E7EB] bg-[#FAFAFA] text-slate-600 hover:text-slate-900 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          Loading monthly schedule...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-12">
          {/* Calendar Grid */}
          <div className="xl:col-span-8">
            <div className="grid grid-cols-7 gap-1 text-center font-mono text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {gridCells.map((cell, idx) => {
                if (!cell.iso || !cell.day) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[58px] rounded-lg border border-transparent bg-slate-50/40 dark:bg-obsidian-950/30"
                    />
                  );
                }

                const items = eventsByDate.get(cell.iso) ?? [];
                const isSelected = selectedDate === cell.iso;
                const isToday = todayIso === cell.iso;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso!)}
                    className={`flex min-h-[58px] flex-col justify-between rounded-lg border p-1.5 text-left transition sm:min-h-[68px] ${
                      isSelected
                        ? "border-emerald-500 bg-emerald-500/10"
                        : isToday
                          ? "border-emerald-500/40 bg-[#FAFAFA] dark:bg-obsidian-950"
                          : "border-[#E5E7EB] bg-[#FAFAFA] hover:border-slate-300 dark:border-slate-800 dark:bg-obsidian-950 dark:hover:border-slate-700"
                    }`}
                  >
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        isToday
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {cell.day}
                    </span>

                    {items.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {items.slice(0, 4).map((item) => (
                          <span
                            key={item.id}
                            className={`h-1.5 w-1.5 rounded-full ${dotColor(item.category)}`}
                            title={item.title}
                          />
                        ))}
                        {items.length > 4 && (
                          <span className="font-mono text-[9px] text-slate-500">
                            +{items.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Date Event Inspector */}
          <div className="flex flex-col rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 xl:col-span-4 dark:border-slate-800 dark:bg-obsidian-950">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2 dark:border-slate-800">
              <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {selectedDate}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {dayEvents.length} item(s)
              </span>
            </div>

            <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto">
              {dayEvents.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No deadlines or tracked work hours on this date.
                </p>
              ) : (
                dayEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-[#E5E7EB] bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-obsidian-900"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${badgeClasses(ev.category)}`}
                      >
                        {ev.category.replace("_", " ")}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {ev.status}
                      </span>
                    </div>
                    <p className="mt-1.5 font-medium text-slate-900 dark:text-slate-100">
                      {ev.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {ev.subtitle}
                    </p>
                    <div className="mt-2 flex justify-end">
                      <Link
                        href={ev.href}
                        className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        Open
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
