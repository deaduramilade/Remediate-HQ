"use client";

import React from "react";

interface AdminPresenceBadgeProps {
  status: "online" | "locked" | "offline";
  route?: string | null;
  compact?: boolean;
  label?: string;
}

export function AdminPresenceBadge({
  status,
  route,
  compact = false,
  label,
}: AdminPresenceBadgeProps) {
  const statusText =
    label ??
    (status === "online" ? "Online" : status === "locked" ? "Locked" : "Offline");

  const pillStyles =
    status === "online"
      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
      : status === "locked"
        ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
        : "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-400";

  const dotColor =
    status === "online"
      ? "bg-emerald-500"
      : status === "locked"
        ? "bg-amber-500"
        : "bg-slate-400 dark:bg-slate-500";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-mono font-medium ${
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]"
      } ${pillStyles}`}
    >
      <span className="relative flex h-2 w-2 shrink-0">
        {status === "online" && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${dotColor}`} />
      </span>
      <span>{statusText}</span>
      {route && !compact && (
        <span className="opacity-75">· {route}</span>
      )}
    </span>
  );
}
