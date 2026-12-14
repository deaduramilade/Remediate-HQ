"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  FileCheck2,
  Lock,
  Mail,
  Server,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { computeWatDaysUntilDue } from "@/lib/sla-timer";
import type {
  ControlDetail,
  EvidenceItemRead,
  FindingRead,
  UserRole,
} from "@/types/grc";

export interface FlashcardItem {
  id: string;
  kind: "CASE" | "CAPA";
  badge: "PDF" | "LINK" | "ENTRY" | "CAPA";
  statusLabel: string;
  domainLabel: string;
  subLabel: string;
  title: string;
  ownerName: string;
  dueDate: string;
  daysUntilDue: number;
  urgency: "rose" | "amber" | "emerald";
  createdAtMs: number;
  openHref: string;
  openLabel: string;
}

interface LiveCaseFlashcardsProps {
  role: UserRole;
  currentUserId?: string;
  evidenceItems: EvidenceItemRead[];
  findings?: FindingRead[];
  controls?: ControlDetail[];
}

function pickDomainIcon(domain: string, kind: "CASE" | "CAPA") {
  if (kind === "CAPA") return Lock;
  const d = domain.toLowerCase();
  if (d.includes("backup")) return Database;
  if (d.includes("incident")) return ShieldAlert;
  if (d.includes("asset")) return Server;
  if (d.includes("access")) return Lock;
  return FileCheck2;
}

function formatDeadlineBanner(dueDate: string, daysUntilDue: number): string {
  const shortDate = (() => {
    try {
      return new Date(`${dueDate}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
      });
    } catch {
      return dueDate;
    }
  })();
  if (daysUntilDue < 0) {
    return `OVERDUE · ${Math.abs(daysUntilDue)}d past SLA (WAT)`;
  }
  if (daysUntilDue === 0) {
    return `Due Today (${shortDate}) · < 24h left (WAT)`;
  }
  if (daysUntilDue <= 2) {
    return `Due ${shortDate} · ${daysUntilDue * 24}h left (WAT)`;
  }
  return `Due ${shortDate} · ${daysUntilDue}d left (WAT)`;
}

export function LiveCaseFlashcards({
  role,
  currentUserId,
  evidenceItems,
  findings = [],
  controls = [],
}: LiveCaseFlashcardsProps) {
  const defaultScope: "priority" | "all" =
    role === "SUPER_ADMIN" || role === "READ_ONLY_AUDITOR" ? "all" : "priority";
  const [scope, setScope] = useState<"priority" | "all">(defaultScope);
  const [mode, setMode] = useState<"latest" | "deadlines">("latest");
  const [pageIdx, setPageIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const priorityLabel =
    role === "EVIDENCE_REVIEWER"
      ? "My Review Queue"
      : role === "CONTROL_OWNER"
        ? "My Assigned Cases"
        : role === "SUPER_ADMIN"
          ? "My Owned"
          : "My Priority Queue";

  const { priorityCards, allCards } = useMemo(() => {
    const controlMap = new Map(controls.map((c) => [c.id, c]));
    const allItems: FlashcardItem[] = [];
    const priorityItems: FlashcardItem[] = [];

    for (const ev of evidenceItems) {
      if (ev.status === "Accepted") continue;
      const days = computeWatDaysUntilDue(ev.due_date);
      const ctl = controlMap.get(ev.control_id);
      const latestVer = ev.versions.length > 0 ? ev.versions[ev.versions.length - 1] : null;
      const badge: FlashcardItem["badge"] = latestVer?.original_filename
        ? "PDF"
        : latestVer?.external_link
          ? "LINK"
          : "ENTRY";

      let urgency: FlashcardItem["urgency"] = "emerald";
      if (days < 0 || ev.status === "Expired" || ev.status === "Rejected") {
        urgency = "rose";
      } else if (days <= 3 || ev.status === "Under Review") {
        urgency = "amber";
      }

      const card: FlashcardItem = {
        id: ev.id,
        kind: "CASE",
        badge,
        statusLabel: ev.status === "Submitted" ? "NEW" : ev.status.toUpperCase(),
        domainLabel: ctl?.domain ?? "Compliance Case",
        subLabel:
          ev.current_version > 0 ? `v${ev.current_version} Proof` : "Awaiting Proof",
        title: ev.title,
        ownerName: ev.owner_name,
        dueDate: ev.due_date,
        daysUntilDue: days,
        urgency,
        createdAtMs: new Date(ev.created_at).getTime() || 0,
        openHref: role === "USER" ? "/cases" : "/evidence",
        openLabel: role === "EVIDENCE_REVIEWER" ? "Review Case" : "Open Case",
      };
      allItems.push(card);

      // Role-scoped priority screening (strict SoD for reviewers, ownership for owners)
      const isMine = Boolean(currentUserId && ev.owner_id === currentUserId);
      const isReviewableByMe =
        (ev.status === "Submitted" || ev.status === "Under Review") &&
        (!currentUserId || ev.owner_id !== currentUserId);

      if (role === "EVIDENCE_REVIEWER" && isReviewableByMe) {
        priorityItems.push(card);
      } else if (role === "CONTROL_OWNER" && isMine) {
        priorityItems.push(card);
      } else if (role === "ADMIN" && (isMine || ev.status === "Submitted" || ev.status === "Under Review")) {
        priorityItems.push(card);
      } else if (role === "SUPER_ADMIN" && isMine) {
        priorityItems.push(card);
      } else if (role === "USER") {
        priorityItems.push(card);
      }
    }

    for (const f of findings) {
      if (f.status === "Closed") continue;
      const days = computeWatDaysUntilDue(f.due_date);
      const ctl = controlMap.get(f.control_id);
      let urgency: FlashcardItem["urgency"] = "amber";
      if (days < 0 || f.status === "Reopened" || f.severity === "Critical") {
        urgency = "rose";
      } else if (days > 5 && f.severity === "Low") {
        urgency = "emerald";
      }

      const statusLabel =
        days < 0 && f.status === "Reopened"
          ? "OVERDUE · REOPENED"
          : days < 0
            ? "OVERDUE"
            : f.status.toUpperCase();

      const card: FlashcardItem = {
        id: f.id,
        kind: "CAPA",
        badge: "CAPA",
        statusLabel,
        domainLabel: ctl?.domain ?? "CAPA Remediation",
        subLabel: `${f.severity} Severity`,
        title: f.title,
        ownerName: f.owner_name,
        dueDate: f.due_date,
        daysUntilDue: days,
        urgency,
        createdAtMs: new Date(f.created_at).getTime() || 0,
        openHref: "/findings",
        openLabel: "Open CAPA",
      };
      allItems.push(card);

      const isMyCapa = Boolean(currentUserId && f.owner_id === currentUserId);
      if (role === "CONTROL_OWNER" && isMyCapa) {
        priorityItems.push(card);
      } else if (role === "ADMIN" && (isMyCapa || f.status === "Reopened" || days < 0)) {
        priorityItems.push(card);
      } else if (role === "SUPER_ADMIN" && isMyCapa) {
        priorityItems.push(card);
      }
    }

    const sortFn =
      mode === "deadlines"
        ? (a: FlashcardItem, b: FlashcardItem) => a.daysUntilDue - b.daysUntilDue
        : (a: FlashcardItem, b: FlashcardItem) => b.createdAtMs - a.createdAtMs;

    return {
      priorityCards: [...priorityItems].sort(sortFn),
      allCards: [...allItems].sort(sortFn),
    };
  }, [evidenceItems, findings, controls, mode, role, currentUserId]);

  const cards = scope === "priority" ? priorityCards : allCards;

  const pageSize = 3;
  const totalPages = Math.max(1, Math.ceil(cards.length / pageSize));
  const safePageIdx = pageIdx % totalPages;

  useEffect(() => {
    setPageIdx(0);
  }, [mode, scope]);

  useEffect(() => {
    if (paused || totalPages <= 1) return;
    const id = window.setInterval(() => {
      setPageIdx((prev) => (prev + 1) % totalPages);
    }, 9000);
    return () => window.clearInterval(id);
  }, [paused, totalPages]);

  if (allCards.length === 0) return null;

  const visibleCards = cards.slice(
    safePageIdx * pageSize,
    safePageIdx * pageSize + pageSize
  );

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="rounded-xl border border-[#E5E7EB] bg-white/95 p-3.5 shadow-sm backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#0B0E14]/85"
    >
      {/* Compact Flashcard Deck Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Zap className="h-3.5 w-3.5" />
          </span>
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-800 dark:text-slate-100">
            Live Case Flashcards
          </h2>

          {/* Role-Scoped Queue vs. All Cases Toggle */}
          {role !== "USER" && role !== "READ_ONLY_AUDITOR" && (
            <div className="ml-1 inline-flex rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5 text-[11px] dark:border-white/[0.10] dark:bg-obsidian-950">
              <button
                type="button"
                onClick={() => setScope("priority")}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  scope === "priority"
                    ? "bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-obsidian-950"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                {priorityLabel} ({priorityCards.length})
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  scope === "all"
                    ? "bg-slate-900 text-white shadow-sm dark:bg-white/15 dark:text-slate-100"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                All Cases ({allCards.length})
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sort Mode Toggle */}
          <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5 text-[11px] dark:border-white/[0.10] dark:bg-obsidian-950">
            <button
              type="button"
              onClick={() => setMode("latest")}
              className={`rounded-md px-2.5 py-1 font-semibold transition ${
                mode === "latest"
                  ? "bg-slate-900 text-white shadow-sm dark:bg-emerald-500 dark:text-obsidian-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              Latest
            </button>
            <button
              type="button"
              onClick={() => setMode("deadlines")}
              className={`rounded-md px-2.5 py-1 font-semibold transition ${
                mode === "deadlines"
                  ? "bg-slate-900 text-white shadow-sm dark:bg-emerald-500 dark:text-obsidian-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              Deadlines
            </button>
          </div>

          {/* Pagination Controls */}
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setPageIdx((prev) => (prev - 1 + totalPages) % totalPages)}
              disabled={totalPages <= 1}
              aria-label="Previous flashcards"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-white/[0.12] dark:bg-obsidian-900 dark:text-slate-200 dark:hover:bg-obsidian-850"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span>
              <strong className="text-slate-900 dark:text-slate-100">{safePageIdx + 1}</strong>/
              {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPageIdx((prev) => (prev + 1) % totalPages)}
              disabled={totalPages <= 1}
              aria-label="Next flashcards"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-white/[0.12] dark:bg-obsidian-900 dark:text-slate-200 dark:hover:bg-obsidian-850"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {visibleCards.length === 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-obsidian-950/60 dark:text-slate-300">
          <span>No pending items in your {priorityLabel.toLowerCase()} right now.</span>
          <button
            type="button"
            onClick={() => setScope("all")}
            className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            View All Cases ({allCards.length}) →
          </button>
        </div>
      ) : (
        /* 3-Thumb Compact Responsive Flashcard Grid */
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {visibleCards.map((card) => {
          const Icon = pickDomainIcon(card.domainLabel, card.kind);

          const borderTone =
            card.urgency === "rose"
              ? "border-rose-500/40 dark:border-rose-500/45"
              : card.urgency === "amber"
                ? "border-amber-500/40 dark:border-amber-500/45"
                : "border-emerald-500/35 dark:border-emerald-500/40";

          const statusTone =
            card.urgency === "rose"
              ? "bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300"
              : card.urgency === "amber"
                ? "bg-amber-500/15 text-amber-800 border-amber-500/30 dark:text-amber-300"
                : "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300";

          const thumbGradient =
            card.urgency === "rose"
              ? "from-rose-500/15 via-rose-950/10 to-slate-900/5 dark:from-rose-500/20 dark:via-[#170C10] dark:to-[#0A0C12]"
              : card.urgency === "amber"
                ? "from-amber-500/15 via-amber-950/10 to-slate-900/5 dark:from-amber-500/20 dark:via-[#17120A] dark:to-[#0A0C12]"
                : "from-emerald-500/15 via-emerald-950/10 to-slate-900/5 dark:from-emerald-500/20 dark:via-[#0B1712] dark:to-[#0A0C12]";

          const iconTone =
            card.urgency === "rose"
              ? "text-rose-500 dark:text-rose-400"
              : card.urgency === "amber"
                ? "text-amber-500 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400";

          const deadlineTone =
            card.urgency === "rose"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"
              : card.urgency === "amber"
                ? "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200";

          return (
            <div
              key={`${card.kind}-${card.id}`}
              className={`flex flex-col justify-between rounded-xl border bg-[#FAFAFA]/95 p-3.5 transition hover:shadow-md dark:bg-[#0E121A]/90 ${borderTone}`}
            >
              <div>
                {/* Top Meta Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded border border-slate-300/80 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-white/[0.14] dark:bg-obsidian-950 dark:text-slate-200">
                      {card.badge}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {card.id}
                    </span>
                  </div>
                  <span
                    className={`truncate rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide ${statusTone}`}
                  >
                    {card.statusLabel}
                  </span>
                </div>

                {/* Compact Visual Thumbnail Artwork Box */}
                <div
                  className={`mt-2.5 flex items-center justify-center gap-2 rounded-lg border border-black/[0.06] bg-gradient-to-br px-3 py-2.5 text-center dark:border-white/[0.08] ${thumbGradient}`}
                >
                  <Icon className={`h-5 w-5 shrink-0 ${iconTone}`} />
                  <p className="truncate font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    {card.domainLabel} · {card.subLabel}
                  </p>
                </div>

                {/* Title & Owner */}
                <h3 className="mt-3 line-clamp-2 text-sm font-semibold leading-snug text-slate-900 dark:text-slate-50">
                  {card.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Owner:{" "}
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {card.ownerName}
                  </span>
                </p>
              </div>

              <div className="mt-3 space-y-2.5">
                {/* WAT Deadline Countdown Pill */}
                <div
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium ${deadlineTone}`}
                >
                  {card.daysUntilDue < 0 ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {formatDeadlineBanner(card.dueDate, card.daysUntilDue)}
                  </span>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href={card.openHref}
                    className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-[#E5E7EB] bg-white text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-white/[0.12] dark:bg-obsidian-950 dark:text-slate-100 dark:hover:bg-white/[0.08]"
                  >
                    {card.openLabel}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                  <Link
                    href={`/messages?to=team:compliance&subject=${encodeURIComponent(
                      `Case Follow-Up: ${card.id} — ${card.title}`
                    )}`}
                    className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-[#E5E7EB] bg-white text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.12] dark:bg-obsidian-950 dark:text-slate-200 dark:hover:bg-white/[0.08]"
                  >
                    <Mail className="h-3 w-3" />
                    Message
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
        </div>
      )}
    </section>
  );
}
