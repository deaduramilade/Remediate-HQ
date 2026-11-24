"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChevronDown, HelpCircle } from "lucide-react";

interface FaqEntry {
  id: string;
  tag: string;
  question: string;
  answer: string;
}

const TAILORED_FAQS: readonly FaqEntry[] = [
  {
    id: "evidence-vs-effectiveness",
    tag: "Core Invariant",
    question: "Does accepting control evidence automatically mark a control as Effective?",
    answer:
      "No. RemediateHQ strictly decouples evidence review status (Requested, Submitted, Under Review, Accepted, Rejected, Expired) from operating effectiveness (Not Assessed, Effective, Ineffective). For example, seeded control CTL-02 has Accepted evidence while staying Not Assessed until an independent reviewer completes testing in /testing.",
  },
  {
    id: "segregation-of-duties",
    tag: "403 Forbidden",
    question: "How does Segregation of Duties (SoD) prevent self-approval?",
    answer:
      "Server-side API guards and UI controls enforce owner_id !== current_user.id across evidence review, control effectiveness testing, and CAPA finding verification/reopening. Even ADMIN and SUPER_ADMIN accounts receive HTTP 403 Forbidden if they attempt to approve, test, or close a record assigned to themselves.",
  },
  {
    id: "session-lock-turnstile",
    tag: "20m / 30m Lock",
    question: "How do the 20-minute user and 30-minute admin session timers work with Cloudflare Turnstile?",
    answer:
      "Sessions enforce an active security lock countdown of 20 minutes for Standard Users (CONTROL_OWNER, EVIDENCE_REVIEWER, READ_ONLY_AUDITOR) and 30 minutes for ADMIN / SUPER_ADMIN accounts. Once the window elapses, protected GRC APIs return HTTP 423 Locked until that same session passes a fresh Cloudflare Turnstile check via POST /api/auth/session/resume. Resuming never extends the non-sliding 24h User / 12h Admin absolute cap.",
  },
  {
    id: "immutable-version-history",
    tag: "Audit Trail",
    question: "Are rejected or replaced evidence versions ever deleted?",
    answer:
      "Never. Uploading a replacement artifact appends v(n+1) while permanently preserving all prior versions (v1, v2, ...) and mandatory reviewer rejection rationale—as demonstrated by EV-019. Security and workflow actions append immutably to /audit-log.",
  },
  {
    id: "cookies-and-auth",
    tag: "Auth & Storage",
    question: "What cookies and authentication controls does RemediateHQ use?",
    answer:
      "Authentication routes through Cloudflare Turnstile before issuing 6-digit Passwordless Email OTPs (10-minute TTL, 5 requests per 15m per IP/email, 3-strike lockout) or Google / Microsoft Entra ID OAuth 2.0 (PKCE S256). Only strictly necessary security cookies (rhq_session, rhq_oauth_state, and Cloudflare Turnstile cookies) are used—with zero advertising or analytics trackers—and attachments require authorized download checks (403 + ATTACHMENT_ACCESS_DENIED on unauthorized access).",
  },
  {
    id: "automated-notifications",
    tag: "Alerts",
    question: "What automated email notifications are sent during workflows?",
    answer:
      "RemediateHQ dispatches event notifications when: (1) a new case is received and auto-assigned (notifying all Admins and Super-Admins), (2) a task is designated to an owner (notifying the assignee and pinning their Newest Assigned Task card on /dashboard), and (3) a finding or case closure is verified complete (emailing the original submitter with the verified solution).",
  },
  {
    id: "paybridge-non-certification",
    tag: "Assurance Scope",
    question: "What is PayBridge NG, and does an Assurance Report certify compliance?",
    answer:
      "PayBridge NG is the fictitious Nigerian FinTech evaluation dataset built for GRC208 Capstone (Group 2), mapping 15 controls to NIST CSF 2.0 alongside 25 evidence items and 8 CAPA findings. Completing control workflows or exporting CSV/PDF Assurance Reports supports audit readiness and does not automatically certify an organization.",
  },
] as const;

export function RemediateHqFaqSection() {
  const [openId, setOpenId] = useState<string>(TAILORED_FAQS[0].id);

  return (
    <section
      id="faq"
      className="w-full border-t border-slate-200/90 bg-[#FAFAFA] py-12 transition-colors sm:py-16 lg:py-20 dark:border-slate-800/90 dark:bg-obsidian-950"
    >
      <div className="rhq-container space-y-8 sm:space-y-10">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-2xl space-y-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <HelpCircle className="h-3.5 w-3.5" />
              Project FAQ · GRC208 Capstone
            </span>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Frequently asked questions on PayBridge NG &amp; Assurance Controls
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-400">
              How RemediateHQ separates evidence acceptance from control effectiveness, enforces
              SoD and 20m / 30m Cloudflare Turnstile session locks, and handles audit readiness.
            </p>
          </div>
          <span className="self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] font-medium text-slate-600 md:self-auto dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-300">
            NIST CSF 2.0 · SoD 403 · 20m / 30m Lock
          </span>
        </div>

        <div className="space-y-2.5">
          {TAILORED_FAQS.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-xl border border-slate-200/90 bg-white transition-colors dark:border-slate-800 dark:bg-obsidian-900"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-panel-${item.id}`}
                  onClick={() => setOpenId(isOpen ? "" : item.id)}
                  className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition hover:bg-slate-50/80 sm:px-6 dark:hover:bg-obsidian-850/60"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
                    <span className="shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {item.tag}
                    </span>
                    <span className="text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-50">
                      {item.question}
                    </span>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 dark:text-slate-400 ${
                      isOpen ? "rotate-180 text-emerald-600 dark:text-emerald-400" : ""
                    }`}
                  />
                </button>

                {isOpen && (
                  <div
                    id={`faq-panel-${item.id}`}
                    className="border-t border-slate-200/80 bg-[#FAFAFA]/70 px-4 py-3.5 text-xs leading-relaxed text-slate-600 sm:px-6 sm:text-sm dark:border-slate-800 dark:bg-obsidian-950/60 dark:text-slate-300"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-4 py-3.5 text-xs sm:flex-row sm:items-center sm:px-6 dark:border-slate-800 dark:bg-obsidian-900">
          <span className="text-slate-600 dark:text-slate-300">
            Ready to inspect seeded PayBridge NG controls or review cookie &amp; data notices?
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] font-semibold">
            <Link href="/login" className="text-emerald-700 hover:underline dark:text-emerald-400">
              /login
            </Link>
            <Link href="/privacy" className="text-slate-700 hover:underline dark:text-slate-200">
              /privacy
            </Link>
            <Link href="/cookies" className="text-slate-700 hover:underline dark:text-slate-200">
              /cookies
            </Link>
            <Link href="/terms" className="text-slate-700 hover:underline dark:text-slate-200">
              /terms
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
