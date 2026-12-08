"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import Link from "next/link";
import { animate } from "motion/react";
import { Activity, ArrowUpRight, RefreshCw, Users } from "lucide-react";
import { AdminPresenceBadge } from "@/components/presence/AdminPresenceBadge";
import type {
  AdminPresenceMemberRead,
  AdminPresenceOverviewResponse,
} from "@/types/grc";
import "./presence-cards.css";

/**
 * Presence Cards — native RemediateHQ adaptation of PinUI (`presence-cards.json`).
 *
 * Preserves PinUI's spring cursor choreography, DPR-aware responsive WIDE/TALL stage scaling,
 * interactive 10x7 workspace activity heatmap, and shared multi-user board cards, while
 * driving every cursor and workflow lane from live RemediateHQ ADMIN & SUPER_ADMIN presence.
 */

export type PresenceCardsProps = {
  theme?: "light" | "dark";
  presence: AdminPresenceOverviewResponse | null;
  loading?: boolean;
  onRefresh?: () => void;
  fill?: boolean;
  autoplay?: boolean;
};

type Pt = [number, number];
type CardId = "activity" | "workflow";
type Layout = { name: "wide" | "tall"; w: number; h: number } & Record<CardId, Pt>;

const WIDE: Layout = {
  name: "wide",
  w: 900,
  h: 320,
  activity: [26, 44],
  workflow: [436, 32],
};
const TALL: Layout = {
  name: "tall",
  w: 468,
  h: 564,
  workflow: [26, 22],
  activity: [54, 304],
};
const MAX_SCALE = 1.08;
const BREATH_WIDE = 0.9;
const BREATH_TALL = 0.94;

function fit(w: number, h: number): { layout: Layout; scale: number } {
  const wide = Math.min(w / WIDE.w, h / WIDE.h);
  const tall = Math.min(w / TALL.w, h / TALL.h);
  const layout = tall > wide * 1.25 ? TALL : WIDE;
  const scale = Math.min(
    layout === TALL ? tall * BREATH_TALL : wide * BREATH_WIDE,
    MAX_SCALE
  );
  return { layout, scale: Math.max(scale, 0.2) };
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const TRAVEL = { type: "spring", duration: 0.95, bounce: 0.14 } as const;
const POP = { type: "spring", duration: 0.45, bounce: 0.35 } as const;
const SOFT = { type: "spring", duration: 0.55, bounce: 0.22 } as const;
const FOLLOW = { type: "spring", stiffness: 420, damping: 34, mass: 0.6 } as const;
const INSTANT = { duration: 0 } as const;

const COLS = 10;
const ROWS = 7;
const PITCH_X = 26.5;
const PITCH_Y = 21;

const WORKFLOW_LANES = [
  {
    route: "/admin",
    matches: ["/admin", "/dashboard"],
    label: "Admin Triage & Dashboard",
    spot: [108, 76] as Pt,
  },
  {
    route: "/super-admin",
    matches: ["/super-admin", "/audit-log"],
    label: "Governance & Audit Log",
    spot: [298, 76] as Pt,
  },
  {
    route: "/evidence",
    matches: ["/evidence", "/cases"],
    label: "Evidence Vault & Cases",
    spot: [108, 146] as Pt,
  },
  {
    route: "/findings",
    matches: ["/findings", "/testing", "/controls"],
    label: "Controls, Testing & CAPA",
    spot: [298, 146] as Pt,
  },
  {
    route: "/dsar",
    matches: ["/dsar", "/reports", "/messages"],
    label: "DSAR, Reports & Mail",
    spot: [108, 214] as Pt,
  },
  {
    route: "/settings",
    matches: ["/settings"],
    label: "Account & Sessions",
    spot: [298, 214] as Pt,
  },
];

const CURSOR_PALETTE = [
  "#10b981",
  "#3b82f6",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
];

const STOP = Symbol("stop");

function laneForRoute(route: string | null | undefined) {
  if (!route) return WORKFLOW_LANES[0];
  return (
    WORKFLOW_LANES.find((l) => l.matches.some((prefix) => route.startsWith(prefix))) ??
    WORKFLOW_LANES[0]
  );
}

function laneTargetForRoute(route: string | null | undefined): Pt {
  return laneForRoute(route).spot;
}

function formatRelativeSeen(iso: string | null | undefined): string {
  if (!iso) return "No recent login";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Recent";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Active now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function formatWatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

type CursorSlot = {
  el: HTMLDivElement | null;
  body: HTMLDivElement | null;
  arrow: HTMLDivElement | null;
  ring: HTMLSpanElement | null;
  label: HTMLSpanElement | null;
};

export default function PresenceCards({
  theme = "dark",
  presence,
  loading = false,
  onRefresh,
  fill = false,
  autoplay = true,
}: PresenceCardsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLSpanElement>(null);
  const [layout, setLayout] = useState<Layout>(WIDE);
  const layoutRef = useRef<Layout>(WIDE);
  const scaleRef = useRef(1);
  const reduceRef = useRef(false);

  const cellEls = useRef<(HTMLDivElement | null)[]>([]);
  const fillEls = useRef<(HTMLDivElement | null)[]>([]);
  const cellLevelsRef = useRef<number[]>(Array(COLS * ROWS).fill(0));
  const cardEls = useRef<Partial<Record<CardId, HTMLElement | null>>>({});
  const cursorEls = useRef<Record<string, CursorSlot>>({});

  const [selectedAdminId, setSelectedAdminId] = useState<string | null>(null);

  const admins = useMemo(() => presence?.admins ?? [], [presence]);
  const activeAdmins = useMemo(
    () => admins.filter((a) => a.status === "online" || a.status === "locked"),
    [admins]
  );

  // Show cursors ONLY for truly live (online or locked) admins so offline users never look active
  const stageCursors = useMemo(() => {
    return activeAdmins.slice(0, 6).map((admin, idx) => ({
      ...admin,
      color: CURSOR_PALETTE[idx % CURSOR_PALETTE.length],
      firstName: admin.full_name.trim().split(/\s+/)[0] || admin.full_name,
    }));
  }, [activeAdmins]);

  const heatmap = useMemo(() => {
    const raw = presence?.activity_heatmap ?? [];
    return Array.from({ length: COLS * ROWS }, (_, i) => ({
      i,
      c: i % COLS,
      r: Math.floor(i / COLS),
      level: Math.max(0, Math.min(3, raw[i] ?? 0)),
    }));
  }, [presence]);

  useEffect(() => {
    heatmap.forEach((cell) => {
      cellLevelsRef.current[cell.i] = cell.level;
      const fillEl = fillEls.current[cell.i];
      if (!fillEl) return;
      if (cell.level > 0) {
        fillEl.dataset.level = String(cell.level);
        animate(fillEl, { opacity: 1, scale: 1 }, { duration: 0.25 });
      } else {
        animate(fillEl, { opacity: 0, scale: 0.85 }, { duration: 0.2 });
      }
    });
  }, [heatmap]);

  const at = (card: CardId, [x, y]: Pt): Pt => {
    const origin = layoutRef.current[card];
    return [origin[0] + x, origin[1] + y];
  };

  // Scale canvas smoothly to container width/height
  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return;

    const measure = () => {
      const { width, height } = root.getBoundingClientRect();
      if (!width || !height) return;
      const next = fit(width, height);
      scaleRef.current = next.scale;
      stage.style.transform = `scale(${next.scale})`;
      if (next.layout !== layoutRef.current) {
        layoutRef.current = next.layout;
        setLayout(next.layout);
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  // Animate real Admin cursors moving between workflow lanes & heatmap cells
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    reduceRef.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let alive = true;
    let onScreen = true;
    let waiters: (() => void)[] = [];

    const awake = () => onScreen && !document.hidden;
    const wake = () => {
      if (!awake()) return;
      const ready = waiters;
      waiters = [];
      ready.forEach((go) => go());
    };

    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      wake();
    });
    observer.observe(root);
    document.addEventListener("visibilitychange", wake);

    const timers = new Set<ReturnType<typeof setTimeout>>();
    const check = () => {
      if (!alive) throw STOP;
    };
    const gate = async () => {
      check();
      if (!awake()) await new Promise<void>((go) => waiters.push(go));
      check();
    };
    const sleep = async (s: number) => {
      await new Promise<void>((go) => {
        const t = setTimeout(() => {
          timers.delete(t);
          go();
        }, s * 1000);
        timers.add(t);
      });
      await gate();
    };

    const cards = (["activity", "workflow"] as const)
      .map((id) => cardEls.current[id])
      .filter(Boolean) as HTMLElement[];
    const cellNodes = cellEls.current.filter(Boolean) as HTMLElement[];
    const bodies = stageCursors
      .map((c) => cursorEls.current[c.user_id]?.body)
      .filter(Boolean) as HTMLElement[];

    // Initialize cursor coordinates on stage
    stageCursors.forEach((c, idx) => {
      const slot = cursorEls.current[c.user_id];
      if (!slot?.el) return;
      const lanePt = laneTargetForRoute(c.current_route);
      const [x, y] = at("workflow", [lanePt[0] + (idx % 2) * 18, lanePt[1] + 10]);
      animate(slot.el, { x, y }, INSTANT);
    });

    const enterAndRoam = async () => {
      if (reduceRef.current) {
        animate([...cards, ...cellNodes, ...bodies], { opacity: 1 }, { duration: 0.2 });
        return;
      }

      animate(
        cards,
        { opacity: [0, 1], y: [10, 0] },
        { type: "spring", duration: 0.65, bounce: 0.14 }
      );
      animate(
        cellNodes,
        { opacity: [0, 1] },
        {
          duration: 0.35,
          ease: EASE_OUT,
          delay: (i: number) => 0.15 + (i % COLS) * 0.025,
        }
      );
      animate(
        bodies,
        { opacity: [0, 1], scale: [0.9, 1] },
        { type: "spring", duration: 0.45, bounce: 0.25, delay: 0.3 }
      );

      if (!autoplay || stageCursors.length === 0) return;

      const loops = stageCursors.map(async (cursor, idx) => {
        await sleep(0.35 + idx * 0.35);
        while (alive) {
          const slot = cursorEls.current[cursor.user_id];
          if (!slot?.el || !slot.arrow || !slot.ring) return;

          // Pinpoint cursor directly on this live admin's real active workspace lane
          const lanePt = laneTargetForRoute(cursor.current_route);
          const [wx, wy] = at("workflow", [
            lanePt[0] + (idx % 3) * 14 - 8,
            lanePt[1] + (idx % 2) * 10,
          ]);
          await animate(slot.el, { x: wx, y: wy }, TRAVEL);
          check();

          if (cursor.status === "online") {
            await animate(slot.arrow, { scale: 0.88 }, { duration: 0.14, ease: EASE_OUT });
            animate(
              slot.ring,
              { scale: [0.35, 1.55], opacity: [0.6, 0] },
              { duration: 0.55, ease: EASE_OUT }
            );
            await animate(slot.arrow, { scale: 1 }, SOFT);
            check();
          }

          await sleep(2.8 + idx * 0.4);
        }
      });

      await Promise.all(
        loops.map((p) =>
          p.catch((err) => {
            if (err !== STOP) throw err;
          })
        )
      );
    };

    void enterAndRoam();

    return () => {
      alive = false;
      observer.disconnect();
      document.removeEventListener("visibilitychange", wake);
      timers.forEach(clearTimeout);
      waiters.forEach((go) => go());
      waiters = [];
    };
  }, [autoplay, layout, stageCursors]);

  const toggleHeatmapCell = (idx: number) => {
    const nextLevel = cellLevelsRef.current[idx] ? 0 : 3;
    cellLevelsRef.current[idx] = nextLevel;
    const fillEl = fillEls.current[idx];
    if (!fillEl) return;
    if (nextLevel) {
      fillEl.dataset.level = String(nextLevel);
      animate(fillEl, { opacity: [0, 1], scale: [0.5, 1] }, POP);
    } else {
      animate(fillEl, { opacity: 0, scale: 0.8 }, { duration: 0.18 });
    }
  };

  // Interactive "you" cursor tag
  const tagShown = useRef(false);
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const tag = tagRef.current;
    const stage = stageRef.current;
    if (!tag || !stage || event.pointerType !== "mouse") return;
    const box = stage.getBoundingClientRect();
    const scale = scaleRef.current;
    const to = {
      x: (event.clientX - box.left) / scale + 14,
      y: (event.clientY - box.top) / scale + 16,
    };
    if (!tagShown.current) {
      tagShown.current = true;
      animate(tag, to, INSTANT);
      animate(tag, { opacity: 1, scale: [0.9, 1] }, { duration: 0.16, ease: EASE_OUT });
      return;
    }
    animate(tag, to, reduceRef.current ? INSTANT : FOLLOW);
  };

  const onPointerLeave = () => {
    const tag = tagRef.current;
    if (!tag || !tagShown.current) return;
    tagShown.current = false;
    animate(tag, { opacity: 0, scale: 0.9 }, { duration: 0.15, ease: EASE_OUT });
  };

  const place = (card: CardId): CSSProperties => ({
    left: layout[card][0],
    top: layout[card][1],
  });

  const focusedAdmin: AdminPresenceMemberRead | undefined =
    admins.find((a) => a.user_id === selectedAdminId) ?? activeAdmins[0] ?? admins[0];

  return (
    <section className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-obsidian-900">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Users className="h-3.5 w-3.5" />
            Live Admin &amp; Super-Admin Presence · Work Flow
          </div>
          <h2 className="mt-0.5 text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
            Real-Time Team Movement Board ({presence?.online_count ?? 0} Online ·{" "}
            {presence?.total_admins ?? admins.length} Total)
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {presence && (
            <AdminPresenceBadge
              status={presence.online_count > 0 ? "online" : "offline"}
              label={`${presence.online_count} Active Now`}
            />
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Sync
            </button>
          )}
        </div>
      </div>

      {/* Pinpointed Live Now Spotlight Strip */}
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-3 text-xs dark:border-emerald-500/25 dark:bg-emerald-950/20">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            Currently Live ({activeAdmins.length})
          </span>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            Updates on every route switch &amp; 15s heartbeat
          </span>
        </div>

        {activeAdmins.length === 0 ? (
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            No Admins or Super-Admins are actively online right now.
          </p>
        ) : (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {activeAdmins.map((live) => {
              const lastAction = live.recent_movements[0];
              return (
                <button
                  key={live.user_id}
                  type="button"
                  onClick={() => setSelectedAdminId(live.user_id)}
                  className="flex flex-col gap-1 rounded-lg border border-emerald-500/30 bg-white/95 px-3 py-2 text-left transition hover:border-emerald-500 dark:bg-obsidian-950/90"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          live.status === "online" ? "animate-pulse bg-emerald-500" : "bg-amber-500"
                        }`}
                      />
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {live.full_name}
                      </span>
                      {live.is_self && (
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white dark:bg-emerald-500 dark:text-obsidian-950">
                          YOU
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {live.role}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      {formatRelativeSeen(live.last_seen_at)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                      {live.current_route || "/dashboard"}
                    </span>
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {live.current_activity || "Active in portal"}
                    </span>
                  </div>
                  {lastAction && (
                    <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      Last action: {lastAction.action} · {lastAction.summary}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive PinUI Collaborative Stage */}
      <div
        ref={rootRef}
        className="ppres"
        data-theme={theme}
        data-fill={fill || undefined}
        data-layout={layout.name}
        role="region"
        aria-label="Live Admin and Super-Admin presence canvas"
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        <div className="ppres__blooms" aria-hidden="true">
          <i className="ppres__bloom ppres__bloom--1" />
          <i className="ppres__bloom ppres__bloom--2" />
          <i className="ppres__bloom ppres__bloom--3" />
        </div>

        <div
          ref={stageRef}
          className="ppres__stage"
          style={{ width: layout.w, height: layout.h }}
        >
          {/* Card 1: 10-Day Admin Activity Heatmap */}
          <section
            ref={(el) => {
              cardEls.current.activity = el;
            }}
            className="ppres__card ppres__card--activity"
            style={place("activity")}
            aria-label="Operations Activity Heatmap"
          >
            <div className="ppres__cardHead">
              <span className="ppres__cardTitle">Operations Heatmap</span>
              <span className="ppres__cardMeta">Last 10 Days · WAT</span>
            </div>

            <div className="ppres__axisRow">
              <span>-9d</span>
              <span>-4d</span>
              <span>Today</span>
            </div>

            <div className="ppres__heatmapWrap">
              <div className="ppres__dayLabels" aria-hidden="true">
                <span>00h</span>
                <span>12h</span>
                <span>20h</span>
              </div>
              <div className="ppres__grid">
                {heatmap.map((cell) => (
                  <div
                    key={cell.i}
                    ref={(el) => {
                      cellEls.current[cell.i] = el;
                    }}
                    className="ppres__cell"
                    style={{ left: cell.c * PITCH_X, top: cell.r * PITCH_Y }}
                    onPointerDown={() => toggleHeatmapCell(cell.i)}
                    title="Operations activity slot"
                  >
                    <div
                      ref={(el) => {
                        fillEls.current[cell.i] = el;
                      }}
                      className="ppres__fill"
                      data-level={cell.level || undefined}
                      style={{ opacity: cell.level ? 1 : 0 }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Card 2: Live Workspace Lanes */}
          <section
            ref={(el) => {
              cardEls.current.workflow = el;
            }}
            className="ppres__card ppres__card--workflow"
            style={place("workflow")}
            aria-label="Active Module Work Lanes"
          >
            <div className="ppres__cardHead">
              <span className="ppres__cardTitle">Active Workspace Flow</span>
              <span className="ppres__cardMeta">PayBridge NG</span>
            </div>

            <div className="ppres__lanes">
              {WORKFLOW_LANES.map((lane) => {
                const occupying = activeAdmins.filter(
                  (a) => laneForRoute(a.current_route).route === lane.route
                );
                return (
                  <div
                    key={lane.route}
                    className="ppres__lane"
                    data-active={occupying.length > 0 ? "true" : "false"}
                  >
                    <div className="ppres__laneRoute">{lane.route}</div>
                    <div className="ppres__laneDesc">{lane.label}</div>
                    <div className="ppres__laneWho">
                      {occupying.length > 0 ? (
                        occupying.slice(0, 2).map((a, idx) => (
                          <span
                            key={a.user_id}
                            className="ppres__laneBadge"
                            style={{
                              background: CURSOR_PALETTE[idx % CURSOR_PALETTE.length],
                            }}
                          >
                            {a.full_name.split(" ")[0]}
                          </span>
                        ))
                      ) : (
                        <span className="ppres__cardMeta">Standby</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Live Collaborative Admin Cursors */}
          <div className="ppres__cursors" aria-hidden="true">
            {stageCursors.map((cursor) => {
              if (!cursorEls.current[cursor.user_id]) {
                cursorEls.current[cursor.user_id] = {
                  el: null,
                  body: null,
                  arrow: null,
                  ring: null,
                  label: null,
                };
              }
              const slot = cursorEls.current[cursor.user_id];
              return (
                <div
                  key={cursor.user_id}
                  ref={(el) => {
                    slot.el = el;
                  }}
                  className="ppres__cursor"
                >
                  <div
                    ref={(el) => {
                      slot.body = el;
                    }}
                    className="ppres__body"
                  >
                    <span
                      ref={(el) => {
                        slot.ring = el;
                      }}
                      className="ppres__ring"
                      style={{ borderColor: cursor.color }}
                    />
                    <div
                      ref={(el) => {
                        slot.arrow = el;
                      }}
                      className="ppres__arrow"
                    >
                      <svg width="24" height="27" viewBox="-4 -4 48 54">
                        <path
                          d="M1 1 L13 42 L20.5 25 L38 19 Z"
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth="7"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M1 1 L13 42 L20.5 25 L38 19 Z"
                          fill={cursor.color}
                          stroke={cursor.color}
                          strokeWidth="3"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                    <span
                      ref={(el) => {
                        slot.label = el;
                      }}
                      className="ppres__name"
                      style={{ left: 16, top: 18, background: cursor.color }}
                    >
                      <span>{cursor.firstName}</span>
                      <span className="opacity-80">· {cursor.role === "SUPER_ADMIN" ? "SA" : "ADM"}</span>
                    </span>
                  </div>
                </div>
              );
            })}
            <span ref={tagRef} className="ppres__you">
              you
            </span>
          </div>
        </div>
      </div>

      {/* Native Roster + Recent Work-Flow Panels */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Online Admins & Movement Directory */}
        <div className="space-y-2.5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Admin &amp; Super-Admin Presence Roster
            </h3>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              Private work hours omitted
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {admins.map((admin) => {
              const selected = focusedAdmin?.user_id === admin.user_id;
              return (
                <button
                  key={admin.user_id}
                  type="button"
                  onClick={() => setSelectedAdminId(admin.user_id)}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                    selected
                      ? "border-emerald-500/45 bg-emerald-50/40 dark:border-emerald-500/45 dark:bg-emerald-500/10"
                      : "border-[#E5E7EB] bg-[#FAFAFA] hover:border-slate-300 dark:border-slate-800 dark:bg-obsidian-950 dark:hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {admin.full_name}
                        </span>
                        {admin.is_self && (
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white dark:bg-emerald-500 dark:text-obsidian-950">
                            YOU
                          </span>
                        )}
                      </div>
                      <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {admin.role}
                        {admin.domain_specialty ? ` · ${admin.domain_specialty}` : ""}
                      </p>
                    </div>
                    <AdminPresenceBadge status={admin.status} compact />
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#E5E7EB] pt-2 text-[11px] dark:border-slate-800">
                    <span className="truncate font-mono text-slate-700 dark:text-slate-300">
                      {admin.current_route || "/dashboard"} ·{" "}
                      <span className="font-sans text-slate-500 dark:text-slate-400">
                        {admin.current_activity || "Standby"}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {formatRelativeSeen(admin.last_seen_at)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Team Work-Flow & Movement Stream */}
        <div className="space-y-2.5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
              {focusedAdmin ? `${focusedAdmin.full_name.split(" ")[0]} & Team Flow` : "Team Work Flow"}
            </h3>
            <Link
              href="/audit-log"
              className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Audit Log
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-xs dark:border-slate-800 dark:bg-obsidian-950">
            {(focusedAdmin && focusedAdmin.recent_movements.length > 0
              ? focusedAdmin.recent_movements
              : presence?.recent_flow ?? []
            )
              .slice(0, 6)
              .map((item, idx) => (
                <div
                  key={`${item.action}-${item.target_id}-${idx}`}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-800 dark:bg-obsidian-900"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {item.action} · {item.target_id}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {formatWatTime(item.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-700 dark:text-slate-300">
                    {item.actor_name ? <strong>{item.actor_name}: </strong> : null}
                    {item.summary}
                  </p>
                </div>
              ))}
            {(!presence || (presence.recent_flow.length === 0 && admins.length === 0)) && (
              <p className="py-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
                No recent admin workflow activity recorded yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
