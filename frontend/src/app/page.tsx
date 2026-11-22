import React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  FlaskConical,
  GitBranch,
  KeyRound,
  Lock,
  ScrollText,
  Shield,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { RhqLogo } from "@/components/brand/RhqLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";

const CLOSED_LOOP_STAGES = [
  {
    step: "01",
    label: "Control Registry",
    detail: "15+ NIST CSF 2.0 controls with mapped owners & review cadences",
    href: "/controls",
  },
  {
    step: "02",
    label: "Multi-Modal Evidence",
    detail: "Entries, private attachments & https:// links with immutable v1..vn",
    href: "/evidence",
  },
  {
    step: "03",
    label: "Independent Testing",
    detail: "Dedicated operating effectiveness verification (SoD guarded)",
    href: "/testing",
  },
  {
    step: "04",
    label: "CAPA & Closure",
    detail: "Findings remediation, reopen guard & automated submitter notification",
    href: "/findings",
  },
];

const GOVERNANCE_CONTROLS = [
  {
    icon: ShieldCheck,
    title: "Cloudflare Edge & Turnstile",
    metric: "Bot & WAF Hardened",
    description:
      "Turnstile verification gates passwordless OTP requests and OAuth triggers before server token issuance.",
  },
  {
    icon: KeyRound,
    title: "Passwordless OTP + Enterprise SSO",
    metric: "Email · Google · Microsoft",
    description:
      "6-digit SHA-256 peppered Email OTP (10m TTL) paired with Google & Microsoft Entra ID PKCE flows.",
  },
  {
    icon: Clock,
    title: "Non-Sliding Session Retention",
    metric: "24h User / 12h Admin",
    description:
      "Hard session cutoffs: 24 hours max for standard users, strict 12 hours for ADMIN & SUPER_ADMIN roles.",
  },
  {
    icon: Lock,
    title: "Server-Side Segregation of Duties",
    metric: "403 Self-Approval Block",
    description:
      "Control owners are structurally blocked from approving their own evidence, testing controls, or closing findings.",
  },
];

const ROUTE_DIRECTORY = [
  { path: "/login", title: "Authentication Gate", role: "Public + Turnstile" },
  { path: "/dashboard", title: "Assurance Dashboard", role: "Pinned Task + 4 KPIs" },
  { path: "/controls", title: "Controls Catalogue", role: "15+ NIST CSF 2.0" },
  { path: "/evidence", title: "Evidence & Versions", role: "Immutable v1..vn" },
  { path: "/testing", title: "Effectiveness Testing", role: "Dedicated SoD Flow" },
  { path: "/findings", title: "Findings & CAPA", role: "Verify / Reopen" },
  { path: "/reports", title: "Assurance Reports", role: "Live DB Exports" },
  { path: "/audit-log", title: "Immutable Audit Log", role: "Append-Only Trail" },
  { path: "/admin", title: "Admin Triage Console", role: "12h Strict Session" },
  { path: "/super-admin", title: "Super-Admin Console", role: "Kill-Switch & RBAC" },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen w-full max-w-none flex-col overflow-x-clip bg-[#FAFAFA] text-slate-900 dark:bg-obsidian-950 dark:text-slate-100">
      {/* Top Command Navigation */}
      <header className="sticky top-0 z-30 w-full border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-obsidian-950/85">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-6 lg:px-10">
          <Link href="/" className="shrink-0 focus:outline-none">
            <RhqLogo />
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-medium text-slate-600 md:flex dark:text-slate-300">
            <a href="#decoupled-assurance" className="hover:text-slate-900 dark:hover:text-white">
              Evidence vs. Effectiveness
            </a>
            <a href="#security-governance" className="hover:text-slate-900 dark:hover:text-white">
              Session Governance
            </a>
            <a href="#module-routes" className="hover:text-slate-900 dark:hover:text-white">
              Modules
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-medium text-emerald-700 lg:inline-flex dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Cloudflare Protected
            </span>
            <ThemeToggle />
            <Link
              href="/login"
              className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:px-3 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:px-3.5 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
            >
              Console
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="w-full flex-1">
        {/* Closed-Loop Assurance Hero */}
        <section className="command-grid-bg relative w-full border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="mx-auto w-full max-w-7xl px-6 py-12 sm:py-16 lg:px-10 lg:py-20">
            <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="min-w-0 space-y-6 lg:col-span-7">
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-sm dark:border-slate-700/80 dark:bg-obsidian-900 dark:text-slate-300">
                  <Shield className="h-3.5 w-3.5 text-emerald-500" />
                  <span>GRC208 Capstone · Nigerian FinTech Assurance</span>
                  <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                    PayBridge NG
                  </span>
                </div>

                <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.1] dark:text-slate-50">
                  Closed-loop control evidence and{" "}
                  <span className="text-emerald-600 dark:text-emerald-400">
                    independent effectiveness
                  </span>{" "}
                  assurance.
                </h1>

                <p className="max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                  RemediateHQ unifies security controls mapped to{" "}
                  <span className="font-mono text-sm text-slate-900 dark:text-slate-100">
                    NIST CSF 2.0
                  </span>
                  , immutable evidence version stacks, Segregation-of-Duties guarded effectiveness
                  testing, and CAPA closure verification in one auditable command center.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                  >
                    Authenticate via Turnstile
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/controls"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200 dark:hover:bg-obsidian-850"
                  >
                    Inspect Controls Registry
                  </Link>
                </div>

                <div className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2 xl:grid-cols-4">
                  {CLOSED_LOOP_STAGES.map((stage) => (
                    <Link
                      key={stage.step}
                      href={stage.href}
                      className="group rounded-xl border border-slate-200 bg-white/95 p-3.5 transition hover:border-emerald-500/40 dark:border-slate-800 dark:bg-obsidian-900/90 dark:hover:border-emerald-500/40"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          STEP {stage.step}
                        </span>
                        <ArrowRight className="h-3 w-3 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-400" />
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {stage.label}
                      </p>
                      <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        {stage.detail}
                      </p>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Command-Center Brand Showcase & Telemetry Preview Column */}
              <div className="space-y-4 lg:col-span-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.65fr_1fr]">
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#070B14] shadow-md dark:border-slate-800">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/brand/rhq-hero-logo-3d.jpg"
                      alt="RemediateHQ 3D Hero Logo Lockup"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#070B14] shadow-md dark:border-slate-800">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/brand/rhq-project-emblem-3d.jpg"
                      alt="RemediateHQ GRC208 NIST CSF 2.0 3D Project Emblem"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-obsidian-900 dark:shadow-black/40">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-emerald-500" />
                      <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                        PAYBRIDGE-NG // LIVE POSTURE INVARIANTS
                      </span>
                    </div>
                    <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:bg-obsidian-800 dark:text-slate-300">
                      WAT UTC+1
                    </span>
                  </div>

                  <div className="mt-4 space-y-3">
                    <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 p-3.5 dark:bg-amber-500/10">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                          CTL-02 · PR.AA-03
                        </span>
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                          Evidence: Accepted
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                        Privileged Payment Switch Access Review
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-400">
                          Effectiveness Status:
                        </span>
                        <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700 dark:border-slate-600 dark:bg-obsidian-800 dark:text-slate-200">
                          Not Assessed
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-obsidian-850">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          EV-019 · Immutable Version Stack
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          <GitBranch className="h-3 w-3" />2 Versions Preserved
                        </span>
                      </div>
                      <div className="mt-2.5 space-y-1.5 font-mono text-[11px]">
                        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700/70 dark:bg-obsidian-900">
                          <span className="text-emerald-700 dark:text-emerald-400">
                            v2 · Submitted
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            Pending SoD Review
                          </span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-rose-500/30 bg-rose-50/70 px-2.5 py-1.5 dark:bg-rose-500/10">
                          <span className="text-rose-700 dark:text-rose-300">
                            v1 · Rejected
                          </span>
                          <span className="text-rose-700/90 dark:text-rose-300/90">
                            Comment retained permanently
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-50/70 px-3.5 py-2.5 text-xs dark:bg-rose-500/10">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          FND-04 · Reopened & Overdue CAPA
                        </span>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                        SoD Verified
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Decoupled Evidence vs. Effectiveness Preview */}
        <section id="decoupled-assurance" className="w-full py-14 sm:py-16">
          <div className="mx-auto w-full max-w-7xl px-6 lg:px-10">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Core Compliance Invariant #1
              </span>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Decoupled Evidence vs. Control Effectiveness
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
                Uploading or accepting supporting files never marks a control{" "}
                <span className="font-mono text-slate-800 dark:text-slate-200">Effective</span>.
                Independent reviewers must execute a separate testing protocol inside{" "}
                <span className="font-mono text-emerald-600 dark:text-emerald-400">/testing</span>.
              </p>
            </div>
            <Link
              href="/testing"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Open Dedicated Testing Module
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {/* Left Card: Evidence Track */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-obsidian-900">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <FileCheck2 className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Track A · Evidence Completeness
                    </h3>
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      controls.evidence_status
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Accepted
                </span>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Validates that the assigned Control Owner submitted required artifacts (structured
                notes, private UUID-keyed attachments, or validated{" "}
                <span className="font-mono">https://</span> references) and an independent reviewer
                accepted the artifact quality.
              </p>

              <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Sample Control</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    CTL-02 (Privileged Access)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Latest Version</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    EV-004 · v2 (v1 preserved)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Auto-Effective Trigger</span>
                  <span className="inline-flex items-center gap-1 font-mono text-rose-600 dark:text-rose-400">
                    <XCircle className="h-3.5 w-3.5" />
                    Strictly Prohibited
                  </span>
                </div>
              </div>
            </div>

            {/* Right Card: Effectiveness Track */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-obsidian-900">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <FlaskConical className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Track B · Operating Effectiveness
                    </h3>
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      controls.effectiveness_status
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-obsidian-800 dark:text-slate-300">
                  Not Assessed
                </span>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Requires an independent tester (<span className="font-mono">tested_by !== owner_id</span>)
                to document the test procedure, sample examined, expected result, actual result, and
                explicit conclusion (<span className="font-mono">Effective</span> or{" "}
                <span className="font-mono">Ineffective</span>).
              </p>

              <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Segregation Guard</span>
                  <span className="inline-flex items-center gap-1 font-mono text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    403 on Self-Test
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Failed Test Action</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    Raises Linked CAPA Finding
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Closure Notification</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    Emails Submitter w/ Solution
                  </span>
                </div>
              </div>
            </div>
          </div>
          </div>
        </section>

        {/* Security & Session Governance Strip */}
        <section
          id="security-governance"
          className="w-full border-y border-slate-200/80 bg-white dark:border-slate-800/80 dark:bg-obsidian-900/60"
        >
          <div className="mx-auto w-full max-w-7xl px-6 py-14 lg:px-10">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div>
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Edge, Identity & Session Hardening
                </span>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                  Security & Session Governance Strip
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Zero hardcoded secrets · Append-only audit_logs · Private signed downloads
              </span>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {GOVERNANCE_CONTROLS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-xl border border-slate-200 bg-[#FAFAFA] p-5 dark:border-slate-800 dark:bg-obsidian-950"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Icon className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-300">
                        {item.metric}
                      </span>
                    </div>
                    <h3 className="mt-3.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Platform Route Directory */}
        <section id="module-routes" className="w-full py-14">
          <div className="mx-auto w-full max-w-7xl px-6 lg:px-10">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Application Shell Routes
              </span>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Ready-to-Wire RemediateHQ Modules
              </h2>
            </div>
            <ScrollText className="h-5 w-5 shrink-0 text-slate-400" />
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {ROUTE_DIRECTORY.map((route) => (
              <Link
                key={route.path}
                href={route.path}
                className="group rounded-xl border border-slate-200 bg-white p-4 transition hover:border-emerald-500/40 dark:border-slate-800 dark:bg-obsidian-900 dark:hover:border-emerald-500/40"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {route.path}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-400" />
                </div>
                <p className="mt-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {route.title}
                </p>
                <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {route.role}
                </p>
              </Link>
            ))}
          </div>
          </div>
        </section>
      </main>

      <AssuranceDisclaimerFooter />
    </div>
  );
}
