"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { DsarQueueCard } from "@/components/admin/DsarQueueCard";

export default function DsarPage() {
  const { session } = usePortalSession();
  const isAuthorized = Boolean(
    session &&
      (session.user.role === "SUPER_ADMIN" ||
        session.user.role === "ADMIN" ||
        session.user.is_dpo)
  );

  if (!isAuthorized) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-amber-500/35 bg-white/95 p-6 text-center shadow-sm dark:border-amber-500/30 dark:bg-[#0D1017]/90">
        <ShieldCheck className="mx-auto h-8 w-8 text-amber-500" />
        <h1 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-50">
          Super-Admin, DPO, or Admin Access Required
        </h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          To request or download your own personal data export, visit your Dashboard or
          Account Settings.
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white/95 p-5 shadow-sm backdrop-blur-md dark:border-white/[0.10] dark:bg-[#0D1017]/85">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
            NDPA 2023 &amp; GDPR · Data Subject Access Requests
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            DSAR Data Release Center
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-slate-600 dark:text-slate-400">
            Review verified user data export requests. Approving a request immediately emails
            the user a zipped folder (<span className="font-mono">.zip</span>) of their
            personal data and unlocks a 7-day download button on their Dashboard with automated
            daily collection reminders.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Dashboard
        </Link>
      </div>

      <DsarQueueCard />
    </div>
  );
}
