"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  MailCheck,
  Paperclip,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { playCaseSubmittedChime } from "@/lib/sound-cues";
import type { EvidenceItemRead } from "@/types/grc";

interface CaseSubmittedCelebrationModalProps {
  caseItem: EvidenceItemRead | null;
  uploadedFilename?: string | null;
  onInspectCase: (item: EvidenceItemRead) => void;
  onClose: () => void;
}

interface ConfettiSpec {
  id: number;
  tx: number;
  ty: number;
  rot: number;
  delayMs: number;
  color: string;
  shape: "ribbon" | "dot" | "star";
  size: number;
}

const CONFETTI_PIECES: ConfettiSpec[] = [
  { id: 1, tx: -138, ty: -102, rot: -210, delayMs: 170, color: "#10B981", shape: "ribbon", size: 10 },
  { id: 2, tx: -108, ty: -134, rot: 165, delayMs: 190, color: "#F59E0B", shape: "star", size: 11 },
  { id: 3, tx: -76, ty: -152, rot: -140, delayMs: 160, color: "#38BDF8", shape: "ribbon", size: 9 },
  { id: 4, tx: -44, ty: -164, rot: 220, delayMs: 210, color: "#34D399", shape: "dot", size: 7 },
  { id: 5, tx: -14, ty: -172, rot: -185, delayMs: 180, color: "#FBBF24", shape: "ribbon", size: 11 },
  { id: 6, tx: 18, ty: -170, rot: 195, delayMs: 165, color: "#A78BFA", shape: "star", size: 10 },
  { id: 7, tx: 52, ty: -160, rot: -160, delayMs: 200, color: "#10B981", shape: "ribbon", size: 10 },
  { id: 8, tx: 86, ty: -146, rot: 240, delayMs: 175, color: "#F59E0B", shape: "dot", size: 7 },
  { id: 9, tx: 118, ty: -124, rot: -200, delayMs: 195, color: "#38BDF8", shape: "star", size: 11 },
  { id: 10, tx: 146, ty: -92, rot: 175, delayMs: 215, color: "#34D399", shape: "ribbon", size: 10 },
  { id: 11, tx: -158, ty: -58, rot: -250, delayMs: 230, color: "#FBBF24", shape: "dot", size: 6 },
  { id: 12, tx: -126, ty: -76, rot: 145, delayMs: 205, color: "#A78BFA", shape: "ribbon", size: 8 },
  { id: 13, tx: -92, ty: -108, rot: -175, delayMs: 225, color: "#FFFFFF", shape: "star", size: 9 },
  { id: 14, tx: -58, ty: -126, rot: 210, delayMs: 240, color: "#10B981", shape: "dot", size: 6 },
  { id: 15, tx: -26, ty: -138, rot: -130, delayMs: 210, color: "#F59E0B", shape: "ribbon", size: 9 },
  { id: 16, tx: 30, ty: -136, rot: 160, delayMs: 235, color: "#38BDF8", shape: "ribbon", size: 9 },
  { id: 17, tx: 66, ty: -122, rot: -215, delayMs: 220, color: "#FFFFFF", shape: "star", size: 9 },
  { id: 18, tx: 102, ty: -104, rot: 185, delayMs: 245, color: "#A78BFA", shape: "dot", size: 7 },
  { id: 19, tx: 134, ty: -70, rot: -165, delayMs: 210, color: "#F59E0B", shape: "ribbon", size: 9 },
  { id: 20, tx: 160, ty: -48, rot: 230, delayMs: 250, color: "#10B981", shape: "dot", size: 6 },
  { id: 21, tx: -148, ty: -16, rot: -190, delayMs: 260, color: "#34D399", shape: "ribbon", size: 8 },
  { id: 22, tx: 150, ty: -12, rot: 200, delayMs: 255, color: "#FBBF24", shape: "ribbon", size: 8 },
  { id: 23, tx: -68, ty: -82, rot: 150, delayMs: 270, color: "#F59E0B", shape: "star", size: 8 },
  { id: 24, tx: 72, ty: -80, rot: -155, delayMs: 265, color: "#34D399", shape: "star", size: 8 },
];

const AUTO_DISMISS_MS = 10000;

export function CaseSubmittedCelebrationModal({
  caseItem,
  uploadedFilename,
  onInspectCase,
  onClose,
}: CaseSubmittedCelebrationModalProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!caseItem) return;
    playCaseSubmittedChime();
  }, [caseItem]);

  useEffect(() => {
    if (!caseItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [caseItem, onClose]);

  useEffect(() => {
    if (!caseItem || paused) return;
    const timer = window.setTimeout(onClose, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [caseItem, paused, onClose]);

  if (!caseItem) return null;

  const latestVersion = caseItem.versions?.[0];
  const attachmentLabel =
    uploadedFilename ||
    latestVersion?.original_filename ||
    (latestVersion?.external_link ? "External Link Attached" : null);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rhq-case-celebration-title"
      className="rhq-animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className="rhq-animate-goodie-pop relative w-full max-w-md overflow-visible rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-2xl dark:border-emerald-500/35 dark:bg-[#0D111A] dark:shadow-[0_24px_80px_-12px_rgba(16,185,129,0.28)]"
      >
        {/* Ambient emerald glow in dark mode */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px -z-10 rounded-2xl bg-gradient-to-b from-emerald-500/20 via-transparent to-amber-500/10 opacity-0 blur-xl dark:opacity-100"
        />

        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss celebration popup"
          className="absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Popping Goodie Box + Confetti Burst Stage */}
        <div className="relative mx-auto -mt-2 mb-3 flex h-28 w-full items-center justify-center overflow-visible">
          {/* Confetti & sparkles radiating out of the goodie box */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0"
          >
            {CONFETTI_PIECES.map((piece) => {
              const style = {
                "--tx": `${piece.tx}px`,
                "--ty": `${piece.ty}px`,
                "--rot": `${piece.rot}deg`,
                "--delay": `${piece.delayMs}ms`,
              } as React.CSSProperties;

              if (piece.shape === "star") {
                return (
                  <svg
                    key={piece.id}
                    viewBox="0 0 16 16"
                    width={piece.size}
                    height={piece.size}
                    style={style}
                    className="rhq-confetti-piece absolute -left-1.5 -top-1.5"
                  >
                    <path
                      d="M8 0l2.1 5.4L16 8l-5.9 2.6L8 16l-2.1-5.4L0 8l5.9-2.6z"
                      fill={piece.color}
                    />
                  </svg>
                );
              }

              if (piece.shape === "dot") {
                return (
                  <span
                    key={piece.id}
                    style={{
                      ...style,
                      width: piece.size,
                      height: piece.size,
                      backgroundColor: piece.color,
                    }}
                    className="rhq-confetti-piece absolute -left-1 -top-1 rounded-full"
                  />
                );
              }

              return (
                <span
                  key={piece.id}
                  style={{
                    ...style,
                    width: piece.size,
                    height: Math.max(4, Math.round(piece.size * 0.45)),
                    backgroundColor: piece.color,
                  }}
                  className="rhq-confetti-piece absolute -left-1 -top-1 rounded-[2px]"
                />
              );
            })}
          </div>

          {/* 3D-styled Emerald & Gold Party Goodie Box SVG */}
          <div className="rhq-animate-box-shake relative flex h-24 w-24 items-center justify-center">
            <svg
              viewBox="0 0 120 120"
              className="h-24 w-24 drop-shadow-[0_12px_20px_rgba(16,185,129,0.32)]"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="rhqBoxFront" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#047857" />
                </linearGradient>
                <linearGradient id="rhqBoxSide" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#059669" />
                  <stop offset="100%" stopColor="#064E3B" />
                </linearGradient>
                <linearGradient id="rhqGoldRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FDE68A" />
                  <stop offset="50%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#D97706" />
                </linearGradient>
              </defs>

              {/* Soft inner golden glow bursting from opened box */}
              <ellipse cx="60" cy="54" rx="28" ry="11" fill="#FDE68A" opacity="0.45" />

              {/* Box base */}
              <rect x="22" y="54" width="76" height="50" rx="8" fill="url(#rhqBoxFront)" />
              <path d="M84 54h14a0 0 0 0 1 0 0v42a8 8 0 0 1-8 8h-6V54z" fill="url(#rhqBoxSide)" opacity="0.35" />

              {/* Vertical gold ribbon on box body */}
              <rect x="52" y="54" width="16" height="50" fill="url(#rhqGoldRibbon)" />
              <rect x="22" y="73" width="76" height="10" fill="url(#rhqGoldRibbon)" opacity="0.92" />

              {/* Popping lid + bow group */}
              <g className="rhq-animate-lid-pop">
                <rect x="17" y="38" width="86" height="18" rx="6" fill="url(#rhqBoxFront)" />
                <rect x="52" y="38" width="16" height="18" fill="url(#rhqGoldRibbon)" />
                {/* Bow loops */}
                <path
                  d="M60 38 C46 22, 32 28, 42 38 Z"
                  fill="url(#rhqGoldRibbon)"
                />
                <path
                  d="M60 38 C74 22, 88 28, 78 38 Z"
                  fill="url(#rhqGoldRibbon)"
                />
                <circle cx="60" cy="36" r="5" fill="#FEF3C7" />
              </g>
            </svg>
          </div>
        </div>

        {/* Status Pill & Headline */}
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-300">
            <Sparkles className="h-3 w-3" />
            Case Submitted &amp; Verified
          </span>
          <h2
            id="rhq-case-celebration-title"
            className="mt-2.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50"
          >
            Case Locked In &amp; Auto-Routed!
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Your case is securely recorded and automatically dispatched to the compliance queue.
          </p>
        </div>

        {/* Actionable Receipt Strip */}
        <div className="mt-4 space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 text-xs dark:border-white/[0.08] dark:bg-white/[0.03]">
          <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-2 dark:border-white/[0.06]">
            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {caseItem.title}
            </span>
            <span className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              {caseItem.id}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-1.5 text-[11px] text-slate-600 sm:grid-cols-2 dark:text-slate-300">
            <div className="flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">
                Assigned: <strong className="text-slate-900 dark:text-slate-100">{caseItem.owner_name}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="font-mono">Due {caseItem.due_date} (WAT)</span>
            </div>
          </div>

          {attachmentLabel && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-200">
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-medium">{attachmentLabel}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold">
                <ShieldCheck className="h-3 w-3" />
                SHA-256 Verified
              </span>
            </div>
          )}

          <div className="flex items-center gap-1.5 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            <MailCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Compliance Admins &amp; assigned handler notified via email</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              onClose();
              onInspectCase(caseItem);
            }}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-500 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            Open Case Details
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Done
          </button>
        </div>

        {/* Auto-dismiss progress bar (pauses on hover) */}
        <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.06]">
          <div
            style={{
              animation: `rhq-progress-shrink ${AUTO_DISMISS_MS}ms linear forwards`,
              animationPlayState: paused ? "paused" : "running",
            }}
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-emerald-500 to-amber-400"
          />
        </div>
      </div>
    </div>
  );
}
