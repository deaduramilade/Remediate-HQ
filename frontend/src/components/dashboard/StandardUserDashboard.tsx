"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderPlus,
  Loader2,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { DsarDashboardBanner } from "@/components/dashboard/DsarDashboardBanner";
import { LiveCaseFlashcards } from "@/components/dashboard/LiveCaseFlashcards";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  fetchMessagesOverview,
  fetchMySubmittedCases,
  GrcApiError,
} from "@/lib/grc-client";
import type { EvidenceItemRead, SessionInfoResponse } from "@/types/grc";

interface StandardUserDashboardProps {
  session: SessionInfoResponse;
}

export function StandardUserDashboard({ session }: StandardUserDashboardProps) {
  const [cases, setCases] = useState<EvidenceItemRead[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUserPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [myCases, msgOverview] = await Promise.all([
        fetchMySubmittedCases(),
        fetchMessagesOverview().catch(() => null),
      ]);
      setCases(myCases);
      setUnreadCount(msgOverview?.unread_count ?? 0);
    } catch (err) {
      setError(
        err instanceof GrcApiError
          ? err.message
          : "Unable to load your case dashboard right now."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUserPortal();
  }, [loadUserPortal]);

  const activeCases = cases.filter(
    (c) => c.status !== "Accepted" && c.status !== "Expired"
  );
  const resolvedCases = cases.filter((c) => c.status === "Accepted");
  const latestCase = cases[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Released DSAR .zip Download Banner (when approved by Super-Admin or DPO) */}
      <DsarDashboardBanner session={session} />

      {/* Welcome & Primary CTA Banner */}
      <section className="rounded-2xl border border-emerald-500/25 bg-white/95 p-6 shadow-sm backdrop-blur-md dark:border-emerald-500/20 dark:bg-[#0D1017]/85">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-3 w-3" />
              Standard User Portal · {session.user.role}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Welcome, {session.user.full_name}
            </h1>
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              Submit new compliance or security cases, track their review progress, receive
              verified solutions by email, and message Compliance Admins directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/cases"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
            >
              <FolderPlus className="h-4 w-4" />
              Submit New Case
            </Link>
            <Link
              href="/messages"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200 dark:hover:bg-obsidian-850"
            >
              <Mail className="h-4 w-4" />
              Messages
              {unreadCount > 0 && (
                <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-obsidian-950">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-4 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Case & Deadline Flashcard Deck (Scoped to Caller's Submitted Cases) */}
      {!loading && cases.length > 0 && (
        <LiveCaseFlashcards role={session.user.role} evidenceItems={cases} />
      )}

      {/* Personal Case KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white/95 p-4 shadow-sm backdrop-blur-md dark:border-white/[0.10] dark:bg-[#0D1017]/85">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Submitted
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50">
            {loading ? "—" : cases.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white/95 p-4 shadow-sm backdrop-blur-md dark:border-white/[0.10] dark:bg-[#0D1017]/85">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Active / In Review
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-600 dark:text-amber-400">
            {loading ? "—" : activeCases.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white/95 p-4 shadow-sm backdrop-blur-md dark:border-white/[0.10] dark:bg-[#0D1017]/85">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Resolved / Accepted
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
            {loading ? "—" : resolvedCases.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white/95 p-4 shadow-sm backdrop-blur-md dark:border-white/[0.10] dark:bg-[#0D1017]/85">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Unread Messages
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50">
            {loading ? "—" : unreadCount}
          </p>
        </div>
      </section>

      {/* Latest Case Highlight + Recent Submissions */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white/95 p-5 shadow-sm backdrop-blur-md dark:border-white/[0.10] dark:bg-[#0D1017]/85">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3.5 dark:border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              My Recent Cases
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track every case you submitted and read completed solutions.
            </p>
          </div>
          <Link
            href="/cases"
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Open Cases Portal
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
            Loading your recent cases...
          </div>
        ) : !latestCase ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <CheckCircle2 className="h-8 w-8 text-emerald-500/60" />
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ready when you are
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              You haven&apos;t submitted a case yet. Submit a new case to have it automatically
              assigned to the right compliance specialist.
            </p>
            <Link
              href="/cases"
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Submit Your First Case
            </Link>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {cases.slice(0, 5).map((item) => (
              <Link
                key={item.id}
                href="/cases"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 transition hover:border-emerald-500/40 dark:border-slate-800 dark:bg-obsidian-950/75 dark:hover:border-emerald-500/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {item.id}
                    </span>
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Handler: {item.owner_name} · Due{" "}
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="h-3 w-3" />
                      {item.due_date}
                    </span>
                  </p>
                </div>
                <StatusPill value={item.status} />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
