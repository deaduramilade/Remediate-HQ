"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  ClipboardList,
  Filter,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { DsarDashboardBanner } from "@/components/dashboard/DsarDashboardBanner";
import { LiveCaseFlashcards } from "@/components/dashboard/LiveCaseFlashcards";
import { StandardUserDashboard } from "@/components/dashboard/StandardUserDashboard";
import { useTheme } from "@/components/theme/ThemeProvider";
import { StatusPill } from "@/components/ui/StatusPill";
import TaskCard, { type TaskCardSubtask } from "@/components/ui/task-card";
import { fetchDashboardSummary, GrcApiError } from "@/lib/grc-client";
import { computeWatDaysUntilDue } from "@/lib/sla-timer";
import type {
  ControlDetail,
  DashboardSummaryResponse,
  EvidenceItemRead,
  FindingRead,
} from "@/types/grc";

function mapStatusToCardStatus(status: string): string {
  if (status === "Accepted" || status === "Closed") return "Done";
  if (status === "Under Review" || status === "Remediation Submitted")
    return "In Review";
  if (status === "Submitted") return "In Progress";
  return "To Do";
}

function mapUrgencyToPriority(daysUntilDue: number, severity?: string): string {
  if (daysUntilDue < 0 || severity === "Critical") return "Urgent";
  if (daysUntilDue <= 5 || severity === "High") return "High";
  if (severity === "Low") return "Low";
  return "Medium";
}

function buildEvidenceSubtasks(
  status: string,
  effectivenessStatus: string
): TaskCardSubtask[] {
  return [
    { label: "Confirm scope", done: true },
    {
      label: "Submit proof",
      done: ["Submitted", "Under Review", "Accepted"].includes(status),
    },
    {
      label: "Reviewer check (SoD)",
      done: status === "Accepted",
    },
    {
      label: "Effectiveness test",
      done: effectivenessStatus === "Effective",
    },
  ];
}

function buildFindingSubtasks(
  status: string,
  effectivenessStatus: string
): TaskCardSubtask[] {
  return [
    { label: "Review root cause", done: true },
    {
      label: "Attach CAPA fix",
      done: ["Remediation Submitted", "Closed"].includes(status),
    },
    {
      label: "Independent close (SoD)",
      done: status === "Closed",
    },
    {
      label: "Re-test control",
      done: effectivenessStatus === "Effective",
    },
  ];
}

type QueueCardModel = {
  id: string;
  taskType: "EVIDENCE_REQUEST" | "CAPA_FINDING";
  controlId: string;
  nistCsfCode: string;
  assessmentPeriod: string;
  title: string;
  description: string;
  ownerId: string;
  ownerName: string;
  dueDate: string;
  daysUntilDue: number;
  evidenceStatus: string;
  effectivenessStatus: string;
  priority: string;
  cardStatus: string;
  subtasks: TaskCardSubtask[];
  actionHref: string;
  actionLabel: string;
  sortWeight: number;
};

function buildPriorityQueue(
  controls: ControlDetail[],
  evidenceItems: EvidenceItemRead[],
  findings: FindingRead[],
  pinnedTaskId: string | undefined
): QueueCardModel[] {
  const controlMap = new Map(controls.map((c) => [c.id, c]));
  const items: QueueCardModel[] = [];

  for (const f of findings) {
    if (f.status === "Closed" || f.id === pinnedTaskId) continue;
    const ctl = controlMap.get(f.control_id);
    const days = computeWatDaysUntilDue(f.due_date);
    const effectiveness = ctl?.effectiveness_status ?? "Ineffective";
    const evidenceStat = ctl?.evidence_status ?? "Under Review";
    const weight =
      (f.is_overdue || days < 0 ? 100 : 0) +
      (f.status === "Reopened" ? 50 : 0) +
      (f.severity === "Critical" ? 30 : f.severity === "High" ? 20 : 10);

    items.push({
      id: f.id,
      taskType: "CAPA_FINDING",
      controlId: f.control_id,
      nistCsfCode: f.nist_csf_code,
      assessmentPeriod: ctl?.review_frequency ?? "CAPA Cycle",
      title: f.title,
      description: f.corrective_action_plan,
      ownerId: f.owner_id,
      ownerName: f.owner_name,
      dueDate: f.due_date,
      daysUntilDue: days,
      evidenceStatus: evidenceStat,
      effectivenessStatus: effectiveness,
      priority: mapUrgencyToPriority(days, f.severity),
      cardStatus: mapStatusToCardStatus(f.status),
      subtasks: buildFindingSubtasks(f.status, effectiveness),
      actionHref: "/findings",
      actionLabel: "Open CAPA Drawer",
      sortWeight: weight,
    });
  }

  for (const ev of evidenceItems) {
    if (ev.status === "Accepted" || ev.id === pinnedTaskId) continue;
    const ctl = controlMap.get(ev.control_id);
    const days = computeWatDaysUntilDue(ev.due_date);
    const effectiveness = ctl?.effectiveness_status ?? "Not Assessed";
    const weight =
      (ev.status === "Expired" || ev.is_expired ? 90 : 0) +
      (ev.status === "Rejected" ? 75 : 0) +
      (days < 0 ? 60 : 0) +
      (ev.status === "Requested" ? 35 : 20);

    items.push({
      id: ev.id,
      taskType: "EVIDENCE_REQUEST",
      controlId: ev.control_id,
      nistCsfCode: ev.nist_csf_code,
      assessmentPeriod: ev.assessment_period,
      title: ev.title,
      description: ev.description,
      ownerId: ev.owner_id,
      ownerName: ev.owner_name,
      dueDate: ev.due_date,
      daysUntilDue: days,
      evidenceStatus: ev.status,
      effectivenessStatus: effectiveness,
      priority: mapUrgencyToPriority(days),
      cardStatus: mapStatusToCardStatus(ev.status),
      subtasks: buildEvidenceSubtasks(ev.status, effectiveness),
      actionHref: "/evidence",
      actionLabel: "Open Evidence Drawer",
      sortWeight: weight,
    });
  }

  return items.sort((a, b) => b.sortWeight - a.sortWeight).slice(0, 4);
}

export default function DashboardPage() {
  const { session } = usePortalSession();
  const { theme } = useTheme();
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [ownerFilter, setOwnerFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!session || session.user.role === "USER") return;
    setLoading(true);
    setError(null);
    try {
      const summary = await fetchDashboardSummary({
        owner_id: ownerFilter || undefined,
        assessment_period: periodFilter || undefined,
        status: statusFilter || undefined,
      });
      setData(summary);
    } catch (err) {
      setError(
        err instanceof GrcApiError
          ? err.message
          : "Unable to load PayBridge NG compliance dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [session, ownerFilter, periodFilter, statusFilter]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (session?.user.role === "USER") {
    return <StandardUserDashboard session={session} />;
  }

  if (loading && !data) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white p-6 text-xs text-slate-600 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-300">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
        Loading PayBridge NG compliance assurance posture...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-4 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  if (!data) return null;

  const { pinned_newest_task: pinned, kpis, filter_options: opts } = data;
  const controlById = new Map(data.controls.map((c) => [c.id, c]));
  const totalEvaluated =
    kpis.controls_effective +
    kpis.controls_ineffective +
    kpis.controls_not_assessed;
  const pct = (count: number) =>
    totalEvaluated > 0 ? Math.round((count / totalEvaluated) * 100) : 0;

  const pinnedControl = pinned ? controlById.get(pinned.control_id) : undefined;
  const pinnedEvidence =
    pinned && pinned.task_type === "EVIDENCE_REQUEST"
      ? data.evidence_items.find((ev) => ev.id === pinned.task_id)
      : undefined;
  const pinnedFinding =
    pinned && pinned.task_type === "CAPA_FINDING"
      ? data.findings.find((f) => f.id === pinned.task_id)
      : undefined;

  const pinnedEffectiveness =
    pinnedControl?.effectiveness_status ?? "Not Assessed";
  const pinnedEvidenceStatus =
    pinnedControl?.evidence_status ??
    (pinned?.task_type === "EVIDENCE_REQUEST" ? pinned.status : "Under Review");
  const pinnedAssessmentPeriod =
    pinnedEvidence?.assessment_period ??
    pinnedControl?.review_frequency ??
    "2026-Q1";
  const pinnedSubtasks = pinned
    ? pinned.task_type === "CAPA_FINDING"
      ? buildFindingSubtasks(pinned.status, pinnedEffectiveness)
      : buildEvidenceSubtasks(pinned.status, pinnedEffectiveness)
    : [];
  const pinnedIsOwn = Boolean(pinned && pinned.owner_id === session?.user.id);

  const priorityQueue = buildPriorityQueue(
    data.controls,
    data.evidence_items,
    data.findings,
    pinned?.task_id
  );

  return (
    <div className="w-full space-y-6">
      {/* DSAR Released .zip Download (Users) + Pending DSAR Approvals (Super-Admin / DPO) */}
      {session && <DsarDashboardBanner session={session} />}

      {/* Live Case & Deadline Flashcard Deck (Role-Scoped Priority View) */}
      <LiveCaseFlashcards
        role={session?.user.role ?? "CONTROL_OWNER"}
        currentUserId={session?.user.id}
        evidenceItems={data.evidence_items}
        findings={data.findings}
        controls={data.controls}
      />

      {/* Pinned Top Banner: Newest Assigned Task & Deadline */}
      {pinned && (
        <section aria-label="Newest Assigned Task and Deadline">
          <TaskCard
            theme={theme}
            fullWidth
            badgeLabel="Newest Assigned Task & Deadline"
            taskId={pinned.task_id}
            controlId={pinned.control_id}
            nistCsfCode={pinned.nist_csf_code}
            assessmentPeriod={pinnedAssessmentPeriod}
            dueDate={pinned.due_date}
            daysUntilDue={pinned.days_until_due}
            title={pinned.title}
            description={pinned.description}
            evidenceStatus={pinnedEvidenceStatus}
            effectivenessStatus={pinnedEffectiveness}
            sodNotice={
              pinnedIsOwn
                ? pinned.task_type === "CAPA_FINDING"
                  ? "Assigned to you · Self-verification blocked (SoD)"
                  : "Assigned to you · Self-approval blocked (SoD)"
                : null
            }
            priority={mapUrgencyToPriority(
              pinned.days_until_due,
              pinnedFinding?.severity
            )}
            status={mapStatusToCardStatus(pinned.status)}
            subtasks={pinnedSubtasks}
            people={[{ name: pinned.owner_name, color: "#d1fae5" }]}
            actionHref={pinned.action_href}
            actionLabel="Work on Task"
          />
        </section>
      )}

      {/* Calm Filter Bar (Owner, Assessment Period, Status) */}
      <section className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Filter className="h-4 w-4 text-emerald-500" />
          <span>Dashboard Filters</span>
        </div>

        <div className="grid w-full flex-1 gap-2.5 sm:grid-cols-3">
          <select
            aria-label="Filter by Owner"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Owners</option>
            {opts.owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} ({u.role})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Assessment Period"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Assessment Periods</option>
            {opts.assessment_periods.map((period) => (
              <option key={period} value={period}>
                {period}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Statuses</option>
            {opts.statuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Primary KPI Row (4 Cards max per row + Test Results panel below) */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/evidence?status=Requested"
          className="rounded-xl border border-[#E5E7EB] bg-white p-5 transition hover:border-amber-500/40 dark:border-slate-800 dark:bg-obsidian-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Outstanding Requests
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-600 dark:text-amber-400">
            {kpis.outstanding_requests}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Pending upload
          </p>
        </Link>

        <Link
          href="/evidence"
          className="rounded-xl border border-[#E5E7EB] bg-white p-5 transition hover:border-rose-500/40 dark:border-slate-800 dark:bg-obsidian-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Expired / Rejected Evidence
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-600 dark:text-rose-400">
            {kpis.expired_or_rejected_evidence}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            EV-014 &amp; EV-019 v1
          </p>
        </Link>

        <Link
          href="/findings"
          className="rounded-xl border border-[#E5E7EB] bg-white p-5 transition hover:border-amber-500/40 dark:border-slate-800 dark:bg-obsidian-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open Findings (CAPA)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50">
            {kpis.open_findings}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Active &amp; reopened
          </p>
        </Link>

        <Link
          href="/findings"
          className="rounded-xl border border-[#E5E7EB] bg-white p-5 transition hover:border-rose-500/40 dark:border-slate-800 dark:bg-obsidian-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Overdue Corrective Actions
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-600 dark:text-rose-400">
            {kpis.overdue_capas}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Past due (FND-04)
          </p>
        </Link>
      </section>

      {/* Priority Action Queue using adapted PinUI TaskCards */}
      {priorityQueue.length > 0 && (
        <section className="space-y-3" aria-label="Priority Action Queue">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Priority Queue
              </h2>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <Link
                href="/evidence"
                className="text-emerald-700 hover:underline dark:text-emerald-400"
              >
                All Evidence Requests →
              </Link>
              <Link
                href="/findings"
                className="text-emerald-700 hover:underline dark:text-emerald-400"
              >
                All CAPA Findings →
              </Link>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 2xl:grid-cols-4">
            {priorityQueue.map((item) => {
              const isOwn = item.ownerId === session?.user.id;
              return (
                <TaskCard
                  key={item.id}
                  theme={theme}
                  taskId={item.id}
                  controlId={item.controlId}
                  nistCsfCode={item.nistCsfCode}
                  assessmentPeriod={item.assessmentPeriod}
                  dueDate={item.dueDate}
                  daysUntilDue={item.daysUntilDue}
                  title={item.title}
                  description={item.description}
                  evidenceStatus={item.evidenceStatus}
                  effectivenessStatus={item.effectivenessStatus}
                  sodNotice={
                    isOwn
                      ? item.taskType === "CAPA_FINDING"
                        ? "Owner — Self-verification blocked (SoD)"
                        : "Owner — Self-approval blocked (SoD)"
                      : null
                  }
                  priority={item.priority}
                  status={item.cardStatus}
                  subtasks={item.subtasks}
                  people={[{ name: item.ownerName, color: "#dbeafe" }]}
                  actionHref={item.actionHref}
                  actionLabel={item.actionLabel}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* Two Balanced Summary Panels */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Panel 1: Decoupled Control Test Results Breakdown */}
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-obsidian-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Control Effectiveness
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Accepted evidence never auto-marks Effective ({kpis.total_controls} controls).
              </p>
            </div>
            <Link
              href="/testing"
              className="shrink-0 font-mono text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Open Control Testing →
            </Link>
          </div>

          <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-obsidian-800">
            <div
              style={{ width: `${pct(kpis.controls_effective)}%` }}
              className="bg-emerald-500"
              title={`Effective: ${kpis.controls_effective}`}
            />
            <div
              style={{ width: `${pct(kpis.controls_ineffective)}%` }}
              className="bg-rose-500"
              title={`Ineffective: ${kpis.controls_ineffective}`}
            />
            <div
              style={{ width: `${pct(kpis.controls_not_assessed)}%` }}
              className="bg-slate-400 dark:bg-slate-600"
              title={`Not Assessed: ${kpis.controls_not_assessed}`}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 text-xs min-[420px]:grid-cols-3">
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
              <StatusPill value="Effective" />
              <p className="mt-2 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                {kpis.controls_effective}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
              <StatusPill value="Ineffective" />
              <p className="mt-2 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                {kpis.controls_ineffective}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
              <StatusPill value="Not Assessed" />
              <p className="mt-2 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                {kpis.controls_not_assessed}
              </p>
            </div>
          </div>
        </div>

        {/* Panel 2: Automated Notification Dispatches */}
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-obsidian-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Bell className="h-4 w-4 shrink-0 text-emerald-500" />
              Notification Log
            </h2>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Admin · Owner · Submitter
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {data.recent_notifications.slice(0, 4).map((notif) => (
              <div
                key={notif.id}
                className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-xs dark:border-slate-800 dark:bg-obsidian-950"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {notif.trigger_type}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    {notif.related_entity_id}
                  </span>
                </div>
                <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {notif.subject}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  To: {notif.recipients.join(", ")}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Needs Attention Priority Table (max 5 columns) */}
      <section className="rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Controls Snapshot
            </h2>
          </div>
          <Link
            href="/controls"
            className="font-mono text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            View all {kpis.total_controls} controls →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 sm:px-5">Control</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">NIST CSF 2.0</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Owner</th>
                <th className="px-3 py-3 sm:px-5">Evidence</th>
                <th className="px-3 py-3 sm:px-5">Effectiveness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              {data.controls.slice(0, 6).map((ctl) => (
                <tr key={ctl.id} className="hover:bg-slate-50/80 dark:hover:bg-obsidian-850/60">
                  <td className="px-3 py-3 sm:px-5">
                    <div>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {ctl.id}
                      </span>{" "}
                      <span className="text-slate-700 dark:text-slate-300">{ctl.title}</span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 md:hidden dark:text-slate-400">
                      {ctl.nist_csf_code} · {ctl.owner_name}
                    </div>
                  </td>
                  <td className="hidden px-3 py-3 font-mono text-slate-600 md:table-cell sm:px-5 dark:text-slate-300">
                    {ctl.nist_csf_code}
                  </td>
                  <td className="hidden px-3 py-3 text-slate-600 md:table-cell sm:px-5 dark:text-slate-300">
                    {ctl.owner_name}
                  </td>
                  <td className="px-3 py-3 sm:px-5">
                    <StatusPill value={ctl.evidence_status} />
                  </td>
                  <td className="px-3 py-3 sm:px-5">
                    <StatusPill value={ctl.effectiveness_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Non-Certification Notice on Dashboard */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="leading-relaxed">
          <strong>Assurance Notice:</strong> Supports PayBridge NG audit readiness only—does not
          certify compliance. Accepted evidence never marks a control Effective until tested
          independently.
        </p>
      </div>
    </div>
  );
}
