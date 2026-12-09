"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import {
  decideDsarExportRequest,
  downloadDsarDataExport,
  fetchAdminDsarQueue,
  fetchUserPrivacyOverview,
  GrcApiError,
  triggerBlobDownload,
} from "@/lib/grc-client";
import type {
  AdminDsarQueueResponse,
  DsarRequestRead,
  SessionInfoResponse,
} from "@/types/grc";

interface DsarDashboardBannerProps {
  session: SessionInfoResponse;
}

export function DsarDashboardBanner({ session }: DsarDashboardBannerProps) {
  const [myExports, setMyExports] = useState<DsarRequestRead[]>([]);
  const [adminQueue, setAdminQueue] = useState<AdminDsarQueueResponse | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canViewQueue =
    session.user.role === "SUPER_ADMIN" ||
    session.user.role === "ADMIN" ||
    Boolean(session.user.is_dpo);

  const loadState = useCallback(async () => {
    try {
      const [privacyRes, queueRes] = await Promise.all([
        fetchUserPrivacyOverview().catch(() => null),
        canViewQueue ? fetchAdminDsarQueue().catch(() => null) : Promise.resolve(null),
      ]);
      if (privacyRes) {
        setMyExports(
          privacyRes.dsar_requests.filter(
            (r) =>
              r.request_type === "DATA_EXPORT" &&
              r.status === "APPROVED_RELEASED" &&
              (r.days_remaining === null ||
                r.days_remaining === undefined ||
                r.days_remaining > 0)
          )
        );
      }
      if (queueRes) {
        setAdminQueue(queueRes);
      }
    } catch {
      // Non-blocking dashboard banner
    }
  }, [canViewQueue]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  async function handleDownloadZip(req: DsarRequestRead) {
    setBusyId(req.id);
    setError(null);
    setNotice(null);
    try {
      const { blob, filename } = await downloadDsarDataExport(req.id);
      triggerBlobDownload(blob, filename);
      // Immediately clear the download banner after successful download; user can request again in /settings
      setMyExports((prev) => prev.filter((item) => item.id !== req.id));
      setNotice(
        `Downloaded ${filename}. Banner cleared — to request a fresh archive later, visit Settings → Privacy & Data Rights.`
      );
      await loadState();
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Failed to download data archive."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleQuickRelease(req: DsarRequestRead) {
    setBusyId(req.id);
    setError(null);
    setNotice(null);
    try {
      await decideDsarExportRequest(req.id, { decision: "APPROVE_RELEASE" });
      setNotice(
        `Approved & released zipped data export (.zip) to ${req.user_name}'s email and Dashboard.`
      );
      await loadState();
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Failed to release data export."
      );
    } finally {
      setBusyId(null);
    }
  }

  const pendingApprovals = (adminQueue?.requests ?? []).filter(
    (r) => r.status === "PENDING_APPROVAL"
  );

  if (myExports.length === 0 && pendingApprovals.length === 0 && !notice && !error) {
    return null;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-2.5">
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{notice}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="shrink-0 font-mono text-[10px] font-semibold uppercase text-emerald-700 hover:underline dark:text-emerald-300"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Compact User DSAR .zip Download Strip (auto-clears after download) */}
      {myExports.map((req) => (
        <section
          key={req.id}
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs shadow-sm backdrop-blur-md dark:border-emerald-500/35 dark:bg-emerald-950/35"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <Download className="h-3.5 w-3.5" />
              DSAR Export Ready (.zip)
            </span>
            {req.days_remaining !== null && req.days_remaining !== undefined && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-800 dark:text-emerald-300">
                <Clock className="h-2.5 w-2.5" />
                {req.days_remaining}d left
              </span>
            )}
            <span className="text-[11px] text-slate-600 dark:text-slate-300">
              Approved by <strong>{req.approved_by_name || "Super-Admin / DPO"}</strong>
            </span>
          </div>
          <button
            type="button"
            disabled={busyId === req.id}
            onClick={() => void handleDownloadZip(req)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            {busyId === req.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download (.zip)
          </button>
        </section>
      ))}

      {/* Compact Super-Admin / DPO Pending Authority Strip */}
      {pendingApprovals.length > 0 && (
        <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs shadow-sm backdrop-blur-md dark:border-amber-500/35 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {pendingApprovals.length} Pending DSAR Approval
                {pendingApprovals.length > 1 ? "s" : ""}
              </span>
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                {adminQueue?.can_approve
                  ? "Release zipped export below or open DSAR Center."
                  : "Read-only: awaiting Super-Admin / DPO approval."}
              </span>
            </div>
            <Link
              href="/dsar"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-500/40 bg-white/90 px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-white dark:bg-obsidian-900 dark:text-amber-200"
            >
              DSAR Center
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="mt-2 space-y-1.5">
            {pendingApprovals.slice(0, 3).map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-white/90 px-3 py-1.5 dark:bg-obsidian-950/85"
              >
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {req.user_name}
                  </span>
                  <span className="font-mono text-slate-500">({req.user_email})</span>
                  <span className="font-mono text-[10px] text-amber-700 dark:text-amber-300">
                    · {req.verified_method}
                  </span>
                </div>
                {adminQueue?.can_approve && (
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleQuickRelease(req)}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-500 px-2.5 text-[11px] font-semibold text-obsidian-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {busyId === req.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    Release (.zip)
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
