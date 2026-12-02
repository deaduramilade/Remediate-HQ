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
    question: "Does accepting evidence mark a control Effective?",
    answer:
      'No. Evidence status and effectiveness stay separate. Controls remain "Not Assessed" until an independent reviewer tests them in Control Testing.',
  },
  {
    id: "segregation-of-duties",
    tag: "403 Forbidden",
    question: "Can owners approve or close their own items?",
    answer:
      "No. Segregation of Duties blocks owners (HTTP 403) from reviewing their evidence, testing their controls, or closing their own CAPAs—even as Admins.",
  },
  {
    id: "session-lock-turnstile",
    tag: "20m / 30m Lock",
    question: "How do the 20m / 30m session timers work?",
    answer:
      "Sessions lock after 20m (users) or 30m (admins) with HTTP 423 until you pass Cloudflare Turnstile to resume. Absolute 24h / 12h caps never extend.",
  },
  {
    id: "immutable-version-history",
    tag: "Audit Trail",
    question: "Are rejected evidence versions deleted?",
    answer:
      "Never. Replacements append v2, v3, etc., while prior versions and reviewer rejection reasons stay permanently visible in the Audit Log.",
  },
  {
    id: "cookies-and-auth",
    tag: "Auth & Storage",
    question: "What cookies and login protections are used?",
    answer:
      "Cloudflare Turnstile guards 6-digit Email OTP and FIDO2/WebAuthn Passkey sign-in. Only strictly necessary security cookies run—zero ads or analytics trackers.",
  },
  {
    id: "automated-notifications",
    tag: "Alerts",
    question: "When does RemediateHQ send emails?",
    answer:
      "Automatically on new intake (to Admins), task assignment (to the owner + dashboard pin), and verified finding closure (solution sent to submitter).",
  },
  {
    id: "paybridge-non-certification",
    tag: "Assurance Scope",
    question: "Does an Assurance Report certify compliance?",
    answer:
      "No. PayBridge NG is a synthetic GRC208 Capstone dataset mapped to NIST CSF 2.0. Reports aid audit readiness and do not grant certification.",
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
              FAQ
            </span>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Quick answers
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-400">
              Key rules behind PayBridge NG compliance workflows.
            </p>
          </div>
          <span className="self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] font-medium text-slate-600 md:self-auto dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-300">
            NIST CSF 2.0 · SoD 403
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
            Explore the portal or legal notices:
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] font-semibold">
            <Link href="/login" className="text-emerald-700 hover:underline dark:text-emerald-400">
              Sign In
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
