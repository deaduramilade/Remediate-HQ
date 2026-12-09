"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Download, X } from "lucide-react";

export interface DownloadToastState {
  id: number;
  filename: string;
  evidenceId: string;
  versionNumber: number;
}

interface DownloadToastProps {
  toast: DownloadToastState | null;
  onDismiss: () => void;
  durationMs?: number;
}

/**
 * Floating auto-fading download confirmation toast rendered above SlideOverDrawer (z-[90]).
 * Notifies users & admins that their protected evidence download succeeded and was audit-logged.
 */
export function DownloadToast({
  toast,
  onDismiss,
  durationMs = 4200,
}: DownloadToastProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!toast) {
      setFading(false);
      return;
    }
    setFading(false);
    const fadeTimer = window.setTimeout(
      () => setFading(true),
      Math.max(1200, durationMs - 600)
    );
    const closeTimer = window.setTimeout(() => {
      onDismiss();
    }, durationMs);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(closeTimer);
    };
  }, [toast, durationMs, onDismiss]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed right-4 bottom-5 z-[90] w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-emerald-500/40 bg-white/95 p-3.5 shadow-2xl backdrop-blur-xl transition-all duration-500 ease-out sm:right-6 dark:border-emerald-400/35 dark:bg-[#0D1117]/95 dark:shadow-black/60 ${
        fading
          ? "pointer-events-none translate-y-2 opacity-0"
          : "translate-y-0 opacity-100"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
          <Download className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-50">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span>Evidence Downloaded</span>
          </div>
          <p className="mt-0.5 truncate font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200">
            {toast.filename}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {toast.evidenceId} · v{toast.versionNumber} · Recorded in Audit Log
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss download notification"
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
