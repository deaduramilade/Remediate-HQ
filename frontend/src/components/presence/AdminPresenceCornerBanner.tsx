"use client";

import React, { useEffect, useRef, useState } from "react";
import { LogIn, LogOut, X } from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { playAdminPresenceCue } from "@/lib/sound-cues";
import type { AdminPresenceBannerEventRead } from "@/types/grc";

const SEEN_STORAGE_KEY = "rhq-seen-admin-banner-events";
const FRESH_WINDOW_MS = 90_000;

interface VisibleToast {
  event: AdminPresenceBannerEventRead;
}

export function AdminPresenceCornerBanner() {
  const { session, isSessionLocked, adminPresence } = usePortalSession();
  const [toasts, setToasts] = useState<VisibleToast[]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const seededInitialRef = useRef(false);
  const timersRef = useRef<Record<string, number>>({});

  const isPrivileged = Boolean(
    session &&
      !isSessionLocked &&
      (session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN") &&
      session.user.admin_presence_banners !== false
  );

  // Restore already-dismissed IDs across page navigation within tab
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.sessionStorage.getItem(SEEN_STORAGE_KEY);
      if (saved) {
        const list = JSON.parse(saved) as string[];
        list.forEach((id) => seenRef.current.add(id));
      }
    } catch {
      // Ignore malformed sessionStorage
    }
  }, []);

  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach((id) => window.clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    if (!isPrivileged || !adminPresence?.recent_auth_events) {
      return;
    }

    const nowMs = Date.now();
    const events = adminPresence.recent_auth_events;

    if (!seededInitialRef.current) {
      seededInitialRef.current = true;
      const freshOnMount: AdminPresenceBannerEventRead[] = [];
      for (const ev of events) {
        if (seenRef.current.has(ev.event_id)) continue;
        seenRef.current.add(ev.event_id);
        const ageMs = nowMs - Date.parse(ev.occurred_at);
        // Only surface very fresh logins from peers on first load (never caller's stale self events)
        if (!Number.isNaN(ageMs) && ageMs <= 20_000 && ev.admin_id !== session?.user.id) {
          freshOnMount.push(ev);
        }
      }
      persistSeen(seenRef.current);
      if (freshOnMount.length > 0) {
        enqueueToasts(freshOnMount);
      }
      return;
    }

    const incoming: AdminPresenceBannerEventRead[] = [];
    for (const ev of events) {
      if (seenRef.current.has(ev.event_id)) continue;
      seenRef.current.add(ev.event_id);
      const ageMs = nowMs - Date.parse(ev.occurred_at);
      if (!Number.isNaN(ageMs) && ageMs <= FRESH_WINDOW_MS) {
        incoming.push(ev);
      }
    }
    if (incoming.length > 0) {
      persistSeen(seenRef.current);
      enqueueToasts(incoming);
    }
  }, [adminPresence?.recent_auth_events, isPrivileged, session?.user.id]);

  function persistSeen(set: Set<string>) {
    try {
      const compact = Array.from(set).slice(-60);
      window.sessionStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage failures
    }
  }

  function enqueueToasts(incoming: AdminPresenceBannerEventRead[]) {
    const newest = incoming.slice(0, 2);
    newest.forEach((ev) => {
      playAdminPresenceCue(ev.event_type);
      const timerId = window.setTimeout(() => {
        dismiss(ev.event_id);
      }, 6500);
      timersRef.current[ev.event_id] = timerId;
    });
    setToasts((prev) => {
      const existingIds = new Set(prev.map((t) => t.event.event_id));
      const added = newest
        .filter((ev) => !existingIds.has(ev.event_id))
        .map((event) => ({ event }));
      return [...added, ...prev].slice(0, 3);
    });
  }

  function dismiss(eventId: string) {
    if (timersRef.current[eventId]) {
      window.clearTimeout(timersRef.current[eventId]);
      delete timersRef.current[eventId];
    }
    setToasts((prev) => prev.filter((item) => item.event.event_id !== eventId));
  }

  if (!isPrivileged || toasts.length === 0) {
    return null;
  }

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-40 flex w-full max-w-xs flex-col gap-2 px-2 sm:px-0"
      aria-live="polite"
      aria-label="Admin login and logout presence alerts"
    >
      {toasts.map(({ event }) => {
        const isLogin = event.event_type === "login";
        const timeStr = new Date(event.occurred_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });

        return (
          <div
            key={event.event_id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-[#E5E7EB] bg-white/95 p-3 text-xs shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-obsidian-900/95"
          >
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
                isLogin
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              }`}
            >
              {isLogin ? (
                <LogIn className="h-3.5 w-3.5" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {event.admin_name}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {timeStr}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                  {event.admin_role}
                </span>{" "}
                · {isLogin ? "signed in to work" : "signed out of work"}
              </p>
            </div>

            <button
              type="button"
              onClick={() => dismiss(event.event_id)}
              aria-label="Dismiss notification"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-obsidian-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
