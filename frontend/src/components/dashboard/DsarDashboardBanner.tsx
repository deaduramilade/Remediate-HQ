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
              (r.status === "APPROVED_RELEASED" || r.status === "DOWNLOADED") &&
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
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice(
        `Downloaded ${filename}. Daily collection reminders have been stopped automatically.`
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
    <div className="space-y-3">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {/* User's Own Released DSAR .zip Download Banner */}
      {myExports.map((req) => (
        <section
          key={req.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3.5 text-xs shadow-sm backdrop-blur-md dark:border-emerald-500/35 dark:bg-emerald-950/35"
        >
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <Download className="h-3.5 w-3.5" />
              Your Released Data Export (.zip) Is Ready
              {req.days_remaining !== null && req.days_remaining !== undefined && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px]">
                  <Clock className="h-3 w-3" />
                  {req.days_remaining}d left
                </span>
              )}
            </div>
            <p className="text-slate-700 dark:text-slate-200">
              Approved by <strong>{req.approved_by_name || "Super-Admin / DPO"}</strong>. A
              copy was also emailed to your address as a <span className="font-mono">.zip</span>{" "}
              attachment.
            </p>
          </div>
          <button
            type="button"
            disabled={busyId === req.id}
            onClick={() => void handleDownloadZip(req)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            {busyId === req.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download Data (.zip)
          </button>
        </section>
      ))}

      {/* Super-Admin / DPO Pending DSAR Requests Card right on Dashboard */}
      {pendingApprovals.length > 0 && (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs shadow-sm backdrop-blur-md dark:border-amber-500/35 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                <ShieldCheck className="h-4 w-4" />
                {pendingApprovals.length} Pending DSAR Data Export Request
                {pendingApprovals.length > 1 ? "s" : ""}
              </div>
              <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                {adminQueue?.can_approve
                  ? "Release the user's zipped data folder (.zip) to their email & Dashboard below, or manage all requests on the dedicated DSAR page."
                  : "Read-only notice: Awaiting Super-Admin or DPO approval."}
              </p>
            </div>
            <Link
              href="/dsar"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-500/40 bg-white/90 px-3 text-xs font-semibold text-amber-900 hover:bg-white dark:bg-obsidian-900 dark:text-amber-200"
            >
              Open DSAR Center
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-3 space-y-2">
            {pendingApprovals.slice(0, 3).map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-white/90 px-3.5 py-2.5 dark:bg-obsidian-950/85"
              >
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {req.user_name}
                  </span>{" "}
                  <span className="font-mono text-[11px] text-slate-500">
                    ({req.user_email})
                  </span>
                  <span className="ml-2 font-mono text-[10px] text-amber-700 dark:text-amber-300">
                    Verified via {req.verified_method}
                  </span>
                </div>
                {adminQueue?.can_approve && (
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleQuickRelease(req)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-obsidian-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {busyId === req.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Approve &amp; Release Data (.zip)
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
