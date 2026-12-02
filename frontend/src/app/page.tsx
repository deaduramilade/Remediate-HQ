"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  FileCheck2,
  FlaskConical,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Menu,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { RhqLogo } from "@/components/brand/RhqLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";
import { RemediateHqFaqSection } from "@/components/compliance/RemediateHqFaqSection";

const PREVIEW_SCENARIOS = [
  {
    id: "untested",
    tabLabel: "Accepted ≠ Effective",
    controlId: "CTL-02",
    controlTitle: "Privileged Payment Switch Access Review",
    nistCode: "PR.AA-05",
    owner: "Core Infrastructure IAM",
    evidenceStatus: "Accepted",
    effectivenessStatus: "Not Assessed",
    artifact: "switch_pam_attestation.pdf",
    integrity: "sha256:8a4f…c91b · Verified",
    actionHref: "/testing",
    actionLabel: "Open Control Testing",
    explanation:
      'Evidence is accepted, but CTL-02 stays "Not Assessed" until an independent reviewer tests it.',
  },
  {
    id: "retained",
    tabLabel: "Version History",
    controlId: "CTL-06",
    controlTitle: "Secondary Region Backup Integrity & Failover",
    nistCode: "PR.DS-11",
    owner: "Cloud Resilience Ops",
    evidenceStatus: "Submitted",
    effectivenessStatus: "Not Assessed",
    artifact: "dr_failover_drill_v2.pdf",
    integrity: "sha256:3c9e…41f0 · v1 Preserved",
    actionHref: "/evidence",
    actionLabel: "Open Evidence Vault",
    explanation:
      "Uploading v2 keeps rejected v1 and reviewer comments permanently in immutable version history.",
  },
  {
    id: "reopened",
    tabLabel: "Overdue CAPA",
    controlId: "CTL-09",
    controlTitle: "Incident Escalation & Regulator Notification Runbook",
    nistCode: "RS.CO-02",
    owner: "Security Operations",
    evidenceStatus: "Expired",
    effectivenessStatus: "Ineffective",
    artifact: "ir_escalation_runbook.pdf",
    integrity: "FND-04 · Reopened CAPA",
    actionHref: "/findings",
    actionLabel: "Open Findings & CAPA",
    explanation:
      "Expired evidence triggered reopened CAPA FND-04. Independent closure automatically notifies the submitter.",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    number: "01",
    title: "Map Controls",
    description:
      "Catalog 15+ PayBridge NG controls mapped to NIST CSF 2.0 with assigned owners.",
    tag: "Governance",
    href: "/controls",
    icon: Layers,
  },
  {
    number: "02",
    title: "Collect & Version",
    description:
      "Submit notes, files, or https:// links. Rejected versions stay permanently visible.",
    tag: "Evidence",
    href: "/evidence",
    icon: FileCheck2,
  },
  {
    number: "03",
    title: "Test Independently",
    description:
      "Reviewers verify operating proof—separate from uploads—and log conclusions.",
    tag: "Testing",
    href: "/testing",
    icon: FlaskConical,
  },
  {
    number: "04",
    title: "Fix & Verify",
    description:
      "Failed tests open CAPA deadlines. Verified closure emails the original submitter.",
    tag: "CAPA",
    href: "/findings",
    icon: RefreshCw,
  },
] as const;

const SECURITY_PILLARS = [
  {
    title: "Cloudflare Turnstile",
    badge: "Edge",
    description:
      "Blocks bots before every OTP send, SSO login, or session resume.",
    icon: ShieldCheck,
  },
  {
    title: "Passwordless OTP & SSO",
    badge: "Auth",
    description:
      "6-digit Email OTP (10m TTL, 3-strike lock) plus FIDO2/WebAuthn Passkeys.",
    icon: KeyRound,
  },
  {
    title: "20m / 30m Session Lock",
    badge: "Sessions",
    description:
      "Locks at 20m (users) or 30m (admins) for Cloudflare re-check. 24h / 12h cap.",
    icon: Clock,
  },
  {
    title: "Automated Alerts",
    badge: "Email",
    description:
      "Emails admins on new intake, owners on deadlines, and submitters on closure.",
    icon: Mail,
  },
] as const;

const ROLE_TIERS = [
  {
    role: "Standard Users",
    session: "20m Lock · 24h Cap",
    summary:
      "Owners upload proof; Reviewers test and verify; Auditors inspect read-only.",
  },
  {
    role: "Admins",
    session: "30m Lock · 12h Cap",
    summary:
      "Manage controls, override task routing, and invite standard users in the Admin Console.",
  },
  {
    role: "Super-Admins",
    session: "30m Lock · 12h Cap",
    summary:
      "Promote roles, audit security posture, and revoke any session instantly.",
  },
] as const;

export default function LandingPage() {
  const router = useRouter();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeScenarioId, setActiveScenarioId] = useState<string>("untested");
  const [portalModal, setPortalModal] = useState<boolean>(false);

  const activeScenario =
    PREVIEW_SCENARIOS.find((s) => s.id === activeScenarioId) ?? PREVIEW_SCENARIOS[0];

  const navLinks = [
    { label: "Workflow", href: "#workflow" },
    { label: "Preview", href: "#controls-testing" },
    { label: "Security", href: "#security" },
    { label: "Roles", href: "#roles" },
    { label: "FAQ", href: "#faq" },
  ];

  function openLogin(tab: "otp" | "passkey") {
    setPortalModal(false);
    router.push(`/login?tab=${tab}`);
  }

  return (
    <div className="flex min-h-screen w-full max-w-none flex-col overflow-x-clip bg-transparent text-slate-900 transition-colors duration-300 dark:text-slate-100">
      {/* 1. Sticky Frosted-Glass Command Navbar (Option A) */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/80 backdrop-blur-xl transition-colors dark:border-white/[0.10] dark:bg-[#0A0A0D]/55">
        <div className="rhq-container flex h-16 items-center justify-between gap-2 sm:gap-3">
          <Link href="/" className="min-w-0 shrink focus:outline-none">
            <RhqLogo />
          </Link>

          <nav
            className="hidden items-center gap-7 text-xs font-medium text-slate-600 md:flex dark:text-slate-300"
            aria-label="Primary Navigation"
          >
            {navLinks.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="transition-colors hover:text-slate-900 dark:hover:text-white"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <ThemeToggle />

            <Link
              href="/login"
              className="hidden whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 md:inline-flex dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200 dark:hover:bg-obsidian-850"
            >
              Sign In
            </Link>
            <button
              type="button"
              onClick={() => setPortalModal(true)}
              className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 md:inline-flex dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
            >
              Launch Portal
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 md:hidden dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown */}
        {mobileMenuOpen && (
          <div className="space-y-3 border-b border-slate-200 bg-white px-[0.2cm] py-4 md:hidden dark:border-slate-800 dark:bg-obsidian-900">
            <div className="flex flex-col space-y-2">
              {navLinks.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-md px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {item.label}
                </a>
              ))}
            </div>
            <div className="flex items-center gap-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex-1 rounded-lg border border-slate-300 bg-white py-2.5 text-center text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
              >
                Sign In
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPortalModal(true);
                }}
                className="flex-1 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-obsidian-950"
              >
                Launch Portal
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="w-full flex-1">
        {/* 2. Option A Hero Section — Seamless Amber-Crystal Prism Backdrop + Frosted Glass Assurance Card */}
        <section className="relative w-full overflow-hidden">
          <div className="rhq-container relative z-10 py-14 sm:py-20 lg:py-28 xl:py-32">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Left Column: Value Proposition & CTAs */}
              <div className="min-w-0 space-y-6 lg:col-span-6">
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-slate-300/80 bg-white/85 px-3.5 py-1.5 text-xs font-medium text-slate-800 backdrop-blur-md dark:border-white/[0.16] dark:bg-white/[0.06] dark:text-slate-100">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>NIST CSF 2.0</span>
                  <span className="text-slate-400 dark:text-white/30">|</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    RemediateHQ
                  </span>
                </div>

                <h1 className="text-3xl font-bold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl lg:text-[52px] xl:text-[56px] dark:text-white">
                  Prove Controls Work.
                  <br />
                  Stay Audit-Ready.
                </h1>

                <p className="max-w-xl text-sm leading-relaxed text-slate-700 sm:text-base dark:text-slate-300/90">
                  Continuous control evidence collection, independent assurance testing, and
                  audit-ready verification for modern security teams.
                </p>

                <div className="flex flex-col items-stretch gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                  <Link
                    href="/login"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 sm:w-auto dark:text-obsidian-950"
                  >
                    Open Portal
                  </Link>
                  <button
                    type="button"
                    onClick={() => setPortalModal(true)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300/80 bg-white/80 px-6 py-3 text-sm font-medium text-slate-900 backdrop-blur-md transition hover:bg-white sm:w-auto dark:border-white/[0.16] dark:bg-white/[0.07] dark:text-white dark:hover:bg-white/[0.13]"
                  >
                    Sign In Options
                  </button>
                </div>
              </div>

              {/* Right Column: Option A Frosted-Glass Control Assurance Card */}
              <div className="min-w-0 lg:col-span-6 lg:pl-8" id="controls-testing">
                <div className="mx-auto max-w-lg space-y-5 rounded-2xl border border-slate-200/90 bg-white/85 p-5 shadow-2xl shadow-slate-900/10 backdrop-blur-xl sm:p-7 dark:border-white/[0.15] dark:bg-[#101218]/65 dark:shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
                  {/* Card Eyebrow & Scenario Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-300">
                      Control Assurance
                    </span>
                    <div className="flex items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 dark:border-white/[0.10] dark:bg-white/[0.05]">
                      {PREVIEW_SCENARIOS.map((sc) => {
                        const isActive = sc.id === activeScenarioId;
                        return (
                          <button
                            key={sc.id}
                            type="button"
                            onClick={() => setActiveScenarioId(sc.id)}
                            className={`rounded-md px-2 py-1 text-[10px] font-medium transition ${
                              isActive
                                ? "bg-white text-slate-900 shadow-xs dark:bg-white/[0.14] dark:text-white"
                                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                            }`}
                          >
                            {sc.tabLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Control Title */}
                  <h2 className="text-xl font-bold leading-snug tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                    {activeScenario.controlId} · {activeScenario.controlTitle}
                  </h2>

                  {/* Option A Stacked Semantic Frosted Pills */}
                  <div className="flex flex-col items-start gap-2.5">
                    <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1 text-xs font-semibold text-emerald-800 backdrop-blur-sm dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-200">
                      Evidence: {activeScenario.evidenceStatus}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-3.5 py-1 text-xs font-semibold text-amber-800 backdrop-blur-sm dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-200">
                      Effectiveness: {activeScenario.effectivenessStatus}
                    </span>
                  </div>

                  {/* Option A JetBrains Mono Key-Value Metadata Block */}
                  <div className="space-y-2.5 border-t border-slate-200/80 pt-4 font-mono text-xs dark:border-white/[0.12]">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        FRAMEWORK
                      </span>
                      <span className="text-right font-medium text-slate-900 dark:text-slate-100">
                        NIST CSF 2.0 · {activeScenario.nistCode}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        OWNER
                      </span>
                      <span className="text-right font-medium text-slate-900 dark:text-slate-100">
                        {activeScenario.owner}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        ARTIFACT
                      </span>
                      <span className="truncate text-right font-medium text-slate-900 dark:text-slate-100">
                        {activeScenario.artifact}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        INTEGRITY
                      </span>
                      <span className="text-right font-medium text-emerald-700 dark:text-emerald-300">
                        {activeScenario.integrity}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Deduplicated 4-Step Closed-Loop Assurance Section */}
        <section id="workflow" className="w-full py-12 sm:py-16 lg:py-20">
          <div className="rhq-container">
            <div className="mb-8 max-w-2xl space-y-2.5 sm:mb-10">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                How It Works
              </span>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                Four steps from control to verified closure
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Every upload, test, and fix logs to one audit trail.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <Link
                    key={step.number}
                    href={step.href}
                    className="group flex flex-col justify-between space-y-5 rounded-xl border border-slate-200/90 bg-white p-5 transition hover:border-emerald-500/45 sm:p-6 dark:border-slate-800 dark:bg-obsidian-900 dark:hover:border-emerald-500/45"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            {step.number}
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {step.tag}
                          </span>
                        </div>
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200">
                          <Icon className="h-4 w-4" />
                        </div>
                      </div>

                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        {step.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                        {step.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <span>Audit-logged</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-700 transition group-hover:translate-x-0.5 dark:text-emerald-400">
                        {step.href} →
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. Enterprise Security & Access Governance Strip */}
        <section
          id="security"
          className="w-full border-y border-slate-200/90 bg-white py-12 transition-colors sm:py-16 lg:py-20 dark:border-slate-800/90 dark:bg-obsidian-900/60"
        >
          <div className="rhq-container space-y-10 sm:space-y-12">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl space-y-2">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Security &amp; Access
                </span>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                  Edge-hardened auth and strict session limits
                </h2>
              </div>
              <span className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 md:self-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Protected by Cloudflare
              </span>
            </div>

            {/* 4 Security & Notification Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SECURITY_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.title}
                    className="space-y-3 rounded-xl border border-slate-200/90 bg-[#FAFAFA] p-5 dark:border-slate-800 dark:bg-obsidian-950"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-obsidian-900 dark:text-emerald-400">
                        <Icon className="h-4 w-4" />
                      </div>
                      <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-300">
                        {pillar.badge}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {pillar.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {pillar.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Role-Based Governance & Session Policy Strip */}
            <div id="roles" className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Roles &amp; Session Timers
                </h3>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  Non-sliding expiry · Zero bypasses
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {ROLE_TIERS.map((tier) => (
                  <div
                    key={tier.role}
                    className="space-y-2.5 rounded-xl border border-slate-200/90 bg-[#FAFAFA] p-5 dark:border-slate-800 dark:bg-obsidian-950"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {tier.role}
                      </span>
                      <span className="shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {tier.session}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {tier.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 5. Tailored Project FAQ */}
        <RemediateHqFaqSection />
      </main>

      <AssuranceDisclaimerFooter />

      {/* Interactive Sign-In / Role Evaluation Modal */}
      {portalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
            onClick={() => setPortalModal(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select PayBridge NG Role"
            className="relative z-10 max-h-[90dvh] w-full max-w-md space-y-5 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-100"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <RhqLogo compact />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Sign In to RemediateHQ
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cloudflare Turnstile · Passkey (FIDO2) &amp; Email OTP
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPortalModal(false)}
                aria-label="Close sign-in dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-300">
              All accounts authenticate through Cloudflare Turnstile with FIDO2 Passkeys or
              6-digit Email OTP. New sign-ups receive least-privilege standard access; Admin and
              Super-Admin privileges are assigned exclusively by authorized Super-Admins.
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-300">
                <span className="inline-flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  Zero-Bypass Authentication
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  24h User · 12h Admin Cap
                </span>
              </div>

              <button
                type="button"
                onClick={() => openLogin("passkey")}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Sign in with Passkey (FIDO2)
              </button>

              <button
                type="button"
                onClick={() => openLogin("otp")}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200 dark:hover:bg-obsidian-850"
              >
                <Mail className="h-3.5 w-3.5 text-emerald-500" />
                Continue with Email OTP
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
