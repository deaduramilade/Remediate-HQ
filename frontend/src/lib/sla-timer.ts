import type { FindingRead } from "@/types/grc";

const WAT_OFFSET_MS = 3_600_000;

export interface CapaSlaCountdown {
  remainingSeconds: number;
  remainingHours: number;
  isOverdue: boolean;
  isUrgent: boolean;
  label: string;
}

/**
 * Parse a YYYY-MM-DD deadline as end-of-day West Africa Time (23:59:59+01:00).
 */
export function parseWatEndOfDayMs(dueDate: string): number {
  const parsed = Date.parse(`${dueDate}T23:59:59+01:00`);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Compute integer WAT calendar-day difference (due_date - today_wat),
 * matching backend `(due_date - _today_wat()).days` with zero UTC drift.
 */
export function computeWatDaysUntilDue(
  dueDate: string,
  nowMs: number = Date.now()
): number {
  const parts = dueDate.split("-").map((part) => Number.parseInt(part, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return 0;
  }
  const [dueYear, dueMonth, dueDay] = parts;
  const watNow = new Date(nowMs + WAT_OFFSET_MS);
  const dueUtcMidnight = Date.UTC(dueYear, dueMonth - 1, dueDay);
  const todayWatMidnight = Date.UTC(
    watNow.getUTCFullYear(),
    watNow.getUTCMonth(),
    watNow.getUTCDate()
  );
  return Math.round((dueUtcMidnight - todayWatMidnight) / 86_400_000);
}

/**
 * Compute exact WAT CAPA SLA countdown using integer floor hours so e.g. 11h 30m
 * displays "11h 30m left" (never off-by-12h "23h" or ceil-rounded "12h").
 */
export function computeCapaSlaCountdown(
  finding: Pick<FindingRead, "due_date" | "status" | "is_overdue" | "sla_due_at">,
  nowMs: number = Date.now()
): CapaSlaCountdown {
  if (finding.status === "Closed") {
    return {
      remainingSeconds: 0,
      remainingHours: 0,
      isOverdue: false,
      isUrgent: false,
      label: "Closed",
    };
  }

  const targetMs = finding.sla_due_at
    ? Date.parse(finding.sla_due_at)
    : parseWatEndOfDayMs(finding.due_date);

  if (!targetMs || Number.isNaN(targetMs)) {
    return {
      remainingSeconds: 0,
      remainingHours: 0,
      isOverdue: Boolean(finding.is_overdue),
      isUrgent: Boolean(finding.is_overdue),
      label: finding.is_overdue ? "Overdue" : finding.due_date,
    };
  }

  const deltaSec = Math.floor((targetMs - nowMs) / 1000);
  if (deltaSec < 0) {
    const overdueSec = Math.abs(deltaSec);
    const label =
      overdueSec >= 86_400
        ? `Overdue · ${Math.floor(overdueSec / 86_400)}d past`
        : `Overdue · ${Math.max(1, Math.floor(overdueSec / 3600))}h past`;
    return {
      remainingSeconds: 0,
      remainingHours: 0,
      isOverdue: true,
      isUrgent: true,
      label,
    };
  }

  const remainingHours = Math.floor(deltaSec / 3600);
  let label: string;
  if (deltaSec < 3600) {
    label = `${Math.max(1, Math.floor(deltaSec / 60))}m left`;
  } else if (deltaSec < 48 * 3600) {
    const mins = Math.floor((deltaSec % 3600) / 60);
    label = mins > 0 ? `${remainingHours}h ${mins}m left` : `${remainingHours}h left`;
  } else {
    const days = Math.floor(deltaSec / 86_400);
    const remHours = Math.floor((deltaSec % 86_400) / 3600);
    label = remHours > 0 ? `${days}d ${remHours}h left` : `${days}d left`;
  }

  return {
    remainingSeconds: deltaSec,
    remainingHours,
    isOverdue: false,
    isUrgent: deltaSec <= 24 * 3600,
    label,
  };
}
