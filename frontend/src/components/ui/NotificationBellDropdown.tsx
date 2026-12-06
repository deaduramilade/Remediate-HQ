"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Loader2, RefreshCw } from "lucide-react";
import { fetchNotifications } from "@/lib/grc-client";
import type { NotificationEventRead, UserRole } from "@/types/grc";

interface NotificationBellDropdownProps {
  userId: string;
  userRole: UserRole;
  disabled?: boolean;
}

function readSeenEpoch(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeSeenEpoch(key: string, value: number) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Failsafe for restricted storage environments
  }
}

function resolveNotificationHref(n: NotificationEventRead, role: UserRole): string {
  const entity = (n.related_entity_id || "").trim();
  if (role === "USER") return "/cases";
  if (entity.startsWith("EV-")) return `/evidence?highlight=${encodeURIComponent(entity)}`;
  if (entity.startsWith("FND-")) return `/findings?highlight=${encodeURIComponent(entity)}`;
  return "/messages";
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function NotificationBellDropdown({
  userId,
  userRole,
  disabled = false,
}: NotificationBellDropdownProps) {
  const storageKey = `rhq_notif_last_seen_${userId}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationEventRead[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastSeenMs, setLastSeenMs] = useState<number>(0);

  useEffect(() => {
    setLastSeenMs(readSeenEpoch(storageKey));
  }, [storageKey]);

  const loadNotifications = useCallback(async () => {
    if (disabled) return;
    setLoading(true);
    try {
      const rows = await fetchNotifications(25);
      setItems(Array.isArray(rows) ? rows : []);
    } catch {
      // Fail-forward: never disrupt header rendering on transient network issues
    } finally {
      setLoading(false);
    }
  }, [disabled]);

  useEffect(() => {
    if (disabled) return;
    void loadNotifications();
    const timer = window.setInterval(() => void loadNotifications(), 45_000);
    return () => window.clearInterval(timer);
  }, [disabled, loadNotifications]);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const unreadCount = useMemo(
    () =>
      items.filter((n) => {
        const ts = Date.parse(n.created_at);
        return Number.isFinite(ts) && ts > lastSeenMs;
      }).length,
    [items, lastSeenMs]
  );

  function markAllSeen() {
    const newest = items.reduce((max, n) => {
      const ts = Date.parse(n.created_at);
      return Number.isFinite(ts) && ts > max ? ts : max;
    }, Date.now());
    setLastSeenMs(newest);
    writeSeenEpoch(storageKey, newest);
  }

  function handleToggle() {
    if (disabled) return;
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      void loadNotifications();
      markAllSeen();
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        disabled={disabled}
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Compliance & Case Notifications"
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 font-mono text-[9px] font-bold text-obsidian-950">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-xl sm:w-96 dark:border-slate-700 dark:bg-[#0D1017]"
        >
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-3.5 py-2.5 dark:border-slate-800">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Notifications ({items.length})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={markAllSeen}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <CheckCheck className="h-3 w-3" />
                Mark read
              </button>
              <button
                type="button"
                onClick={() => void loadNotifications()}
                disabled={loading}
                aria-label="Refresh notifications"
                className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-obsidian-850"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="max-h-80 divide-y divide-[#E5E7EB] overflow-y-auto dark:divide-slate-800">
            {items.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No notifications yet. Case alerts and task updates will appear here.
              </p>
            ) : (
              items.map((n) => (
                <Link
                  key={n.id}
                  href={resolveNotificationHref(n, userRole)}
                  onClick={() => setOpen(false)}
                  className="block px-3.5 py-2.5 text-xs transition hover:bg-slate-50 dark:hover:bg-obsidian-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                      {n.trigger_type.replaceAll("_", " ")}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatRelativeTime(n.created_at)}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 font-semibold text-slate-900 dark:text-slate-100">
                    {n.subject}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">
                    {n.summary}
                  </p>
                </Link>
              ))
            )}
          </div>

          <div className="border-t border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2 text-right dark:border-slate-800 dark:bg-obsidian-950">
            <Link
              href="/messages"
              onClick={() => setOpen(false)}
              className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Open Messages Inbox →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
