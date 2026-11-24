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
import { useTheme } from "@/components/theme/ThemeProvider";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";
import { RemediateHqFaqSection } from "@/components/compliance/RemediateHqFaqSection";
import { StatusPill } from "@/components/ui/StatusPill";

const PREVIEW_SCENARIOS = [
  {
    id: "untested",
    tabLabel: "Evidence Accepted (Untested)",
    controlId: "CTL-02",
    controlTitle: "Privileged Payment Switch Access Review",
    nistCode: "PR.AA-05",
    owner: "Adaeze Okafor",
    evidenceStatus: "Accepted",
    effectivenessStatus: "Not Assessed",
    versionTag: "EV-003 / EV-004 · Accepted",
    sodNote: "Blocked (403): Owner cannot self-approve or self-test",
    policyTag: "20m User / 30m Admin Lock · 24h / 12h Cap",
    actionHref: "/testing",
    actionLabel: "Inspect in /testing",
    explanation:
      'Supporting switch access evidence is accepted, yet Control Effectiveness remains "Not Assessed" until an independent reviewer executes operating testing.',
  },
  {
    id: "retained",
    tabLabel: "Immutable Replacements",
    controlId: "CTL-06",
    controlTitle: "Secondary Region Backup Integrity & Failover",
    nistCode: "PR.DS-11",
    owner: "Chinedu Obi",
    evidenceStatus: "Submitted",
    effectivenessStatus: "Not Assessed",
    versionTag: "EV-019 · v2 (v1 Rejected kept)",
    sodNote: "Pending independent review by Tunde Bakare",
    policyTag: "20m User / 30m Admin Lock · 24h / 12h Cap",
    actionHref: "/evidence",
    actionLabel: "Inspect EV-019 Stack",
    explanation:
      "When Chinedu uploaded v2 replacement proof, prior rejected v1 along with Tunde Bakare's exact rejection rationale remained permanently visible in the version stack.",
  },
  {
    id: "reopened",
    tabLabel: "CAPA Reopened & Overdue",
    controlId: "CTL-09",
    controlTitle: "Incident Escalation & Regulator Notification Runbook",
    nistCode: "RS.CO-02",
    owner: "Musa Danjuma",
    evidenceStatus: "Expired",
    effectivenessStatus: "Ineffective",
    versionTag: "FND-04 · Reopened / EV-014 Expired",
    sodNote: "Independent verifier closure + submitter email",
    policyTag: "20m User / 30m Admin Lock · 24h / 12h Cap",
    actionHref: "/findings",
    actionLabel: "Inspect FND-04 CAPA",
    explanation:
      "Expired evidence (EV-014) and inadequate initial remediation triggered a reopened, overdue CAPA (FND-04). Closing it automatically emails the original submitter with the verified solution.",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    number: "01",
    title: "Control Library & NIST CSF 2.0 Mapping",
    description:
      "Catalog 15+ PayBridge NG FinTech controls across access, assets, backups, incident response, and governance—each mapped to NIST CSF 2.0 outcomes with assigned owners.",
    tag: "Governance & Ownership",
    href: "/controls",
    icon: Layers,
  },
  {
    number: "02",
    title: "Multi-Modal Evidence & Version History",
    description:
      "Request evidence with assessment periods and deadlines. Owners submit structured notes, private UUID attachments, or https:// links while rejected versions remain immutable.",
    tag: "Immutable Trail",
    href: "/evidence",
    icon: FileCheck2,
  },
  {
    number: "03",
    title: "Independent Control Testing",
    description:
      "Dedicated effectiveness testing separates document uploads from operating proof. Reviewers record test procedures, samples examined, expected vs. actual results, and conclusions.",
    tag: "Decoupled Assurance",
    href: "/testing",
    icon: FlaskConical,
  },
  {
    number: "04",
    title: "Corrective Actions & Verified Closure",
    description:
      "Failed tests raise severity-ranked findings with CAPA deadlines. Reviewers verify closure or reopen inadequate fixes, automatically emailing the submitter with the final solution.",
    tag: "Closed-Loop CAPA",
    href: "/findings",
    icon: RefreshCw,
  },
] as const;

const SECURITY_PILLARS = [
  {
    title: "Cloudflare WAF & Turnstile",
    badge: "Edge Defense",
    description:
      "All portal and auth triggers enforce Cloudflare Turnstile verification before OTP issuance or OAuth redirects, blocking automated credential abuse.",
    icon: ShieldCheck,
  },
  {
    title: "Passwordless OTP & SSO",
    badge: "Modern Auth",
    description:
      "Frictionless sign-in and sign-up via 6-digit expiring Email OTP alongside Google and Microsoft Entra ID OAuth 2.0 PKCE federation.",
    icon: KeyRound,
  },
  {
    title: "20m / 30m Lock & Turnstile Resume",
    badge: "Strict Retention",
    description:
      "Sessions lock after 20 minutes for standard users and 30 minutes for Admins until resumed via a Cloudflare Turnstile check, within fixed 24h / 12h non-sliding caps.",
    icon: Clock,
  },
  {
    title: "Automated Event Notifications",
    badge: "Real-Time Alerts",
    description:
      "Instant emails notify Admins on new case triage, highlight newest deadlines on owner dashboards, and deliver completed solutions to submitters.",
    icon: Mail,
  },
] as const;

const ROLE_TIERS = [
  {
    role: "Standard User (Owner / Reviewer / Auditor)",
    session: "20m Lock · 24h Cap",
    summary:
      "Control Owners submit evidence and CAPA proof; Reviewers evaluate artifacts and execute independent tests; Auditors inspect read-only records. Locks every 20m for Cloudflare re-check.",
  },
  {
    role: "Admin (Compliance Manager)",
    session: "30m Lock · 12h Cap",
    summary:
      "Oversees control libraries, overrides auto-routed task assignments, manages standard user roles in /admin, and monitors PayBridge NG readiness. Locks every 30m for Cloudflare re-check.",
  },
  {
    role: "Super-Admin (Platform Governance)",
    session: "30m Lock · 12h Cap",
    summary:
      "Governs Admin privilege elevation, Cloudflare & SSO/OTP security policies, instant session kill-switch revocation, and append-only audit log exports. Locks every 30m for Cloudflare re-check.",
  },
] as const;

const DEMO_ROLES = [
  {
    name: "Control Owner",
    personaName: "Adaeze Okafor",
    email: "adaeze.okafor@paybridge.ng",
    ttl: "20m Lock · 24h Max",
  },
  {
    name: "Evidence Reviewer",
    personaName: "Tunde Bakare",
    email: "tunde.bakare@paybridge.ng",
    ttl: "20m Lock · 24h Max",
  },
  {
    name: "Super-Admin",
    personaName: "Dolapo Olayimika Johnson",
    email: "dolapo.johnson@paybridge.ng",
    ttl: "30m Lock · 12h Strict",
  },
  {
    name: "Super-Admin",
    personaName: "Samuel Okunribido",
    email: "samuel.okunribido@paybridge.ng",
    ttl: "30m Lock · 12h Strict",
  },
] as const;

const LOOP_NODES = [
  { label: "DETECT", cx: 140, cy: 115, color: "#F43F5E" },
  { label: "COLLECT", cx: 365, cy: 85, color: "#3B82F6" },
  { label: "TEST", cx: 560, cy: 165, color: "#8B5CF6" },
  { label: "REMEDIATE", cx: 475, cy: 360, color: "#F59E0B" },
  { label: "VERIFY", cx: 215, cy: 335, color: "#10B981" },
] as const;

function RemediateHQHeroBackdrop({ isDark }: { isDark: boolean }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Subtle 3D Hero Brand Layer */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/rhq-hero-logo-3d.jpg"
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-center opacity-15 dark:opacity-25"
      />

      {/* Command-Center Gradient Scrim */}
      <div
        className="absolute inset-0 transition-colors duration-300"
        style={{
          background: isDark
            ? "radial-gradient(ellipse 85% 75% at 70% 25%, rgba(16, 185, 129, 0.14) 0%, rgba(7, 11, 20, 0.88) 48%, rgba(7, 11, 20, 0.96) 88%)"
            : "radial-gradient(ellipse 85% 75% at 70% 25%, rgba(16, 185, 129, 0.10) 0%, rgba(250, 250, 250, 0.88) 48%, rgba(250, 250, 250, 0.96) 88%)",
        }}
      />

      {/* Precision Architectural Blueprint Grid */}
      <svg
        className={`absolute inset-0 h-full w-full ${
          isDark ? "stroke-slate-700/35" : "stroke-slate-400/25"
        } [mask-image:radial-gradient(ellipse_90%_80%_at_55%_35%,#000_60%,transparent_100%)]`}
        fill="none"
      >
        <defs>
          <pattern
            id="rhq-command-grid"
            width="44"
            height="44"
            patternUnits="userSpaceOnUse"
          >
            <path d="M 44 0 L 0 0 0 44" strokeWidth="1" />
            <circle cx="0" cy="0" r="1.2" fill={isDark ? "#334155" : "#94A3B8"} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#rhq-command-grid)" />
      </svg>

      {/* Closed-Loop Pentagon Telemetry Circuit (Detect -> Collect -> Test -> Remediate -> Verify) */}
      <svg
        className="pointer-events-none absolute -right-12 top-16 h-auto w-[96%] max-w-[540px] opacity-20 sm:right-0 sm:top-6 sm:w-[75%] sm:max-w-[660px] sm:opacity-35 lg:w-[54%] lg:max-w-[780px] lg:opacity-80 xl:w-[52%]"
        viewBox="0 0 680 440"
        fill="none"
      >
        <defs>
          <linearGradient
            id="rhq-loop-stroke"
            x1="120"
            y1="80"
            x2="560"
            y2="360"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.65" />
            <stop offset="50%" stopColor="#10B981" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0.65" />
          </linearGradient>
        </defs>

        <circle
          cx="355"
          cy="220"
          r="195"
          stroke={isDark ? "#1E293B" : "#CBD5E1"}
          strokeWidth="1.2"
          strokeDasharray="6 6"
        />
        <circle
          cx="355"
          cy="220"
          r="138"
          stroke={isDark ? "#065F46" : "#6EE7B7"}
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />

        <polygon
          points="140,115 365,85 560,165 475,360 215,335"
          stroke="url(#rhq-loop-stroke)"
          strokeWidth="2"
          fill={isDark ? "rgba(11, 17, 29, 0.35)" : "rgba(255, 255, 255, 0.45)"}
        />

        <line
          x1="140"
          y1="115"
          x2="475"
          y2="360"
          stroke={isDark ? "#334155" : "#94A3B8"}
          strokeOpacity="0.45"
          strokeDasharray="4 4"
        />
        <line
          x1="365"
          y1="85"
          x2="215"
          y2="335"
          stroke={isDark ? "#334155" : "#94A3B8"}
          strokeOpacity="0.45"
          strokeDasharray="4 4"
        />

        {LOOP_NODES.map((node) => (
          <g key={node.label} transform={`translate(${node.cx}, ${node.cy})`}>
            <circle r="13" fill={node.color} fillOpacity="0.18" />
            <circle
              r="5.5"
              fill={node.color}
              stroke={isDark ? "#070B14" : "#FFFFFF"}
              strokeWidth="1.5"
            />
            <rect
              x="-38"
              y="14"
              width="76"
              height="20"
              rx="5"
              fill={isDark ? "#0F172A" : "#FFFFFF"}
              stroke={isDark ? "#334155" : "#CBD5E1"}
              strokeWidth="1"
            />
            <text
              x="0"
              y="27.5"
              textAnchor="middle"
              fill={isDark ? "#E2E8F0" : "#0F172A"}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fontSize="9.5"
              fontWeight="700"
              letterSpacing="0.8"
            >
              {node.label}
            </text>
          </g>
        ))}
      </svg>

      {/* Bottom-Right Live Telemetry Status Strip */}
      <div
        className={`absolute bottom-5 right-6 hidden items-center gap-2.5 rounded-lg border px-3.5 py-2 font-mono text-[11px] backdrop-blur-md xl:right-12 xl:flex 2xl:right-16 ${
          isDark
            ? "border-slate-700/80 bg-slate-900/75 text-slate-300"
            : "border-slate-300/90 bg-white/85 text-slate-700"
        }`}
      >
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        <span>CLOSED-LOOP TELEMETRY: DETECT → COLLECT → TEST → REMEDIATE → VERIFY</span>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeScenarioId, setActiveScenarioId] = useState<string>("untested");
  const [portalModal, setPortalModal] = useState<"signin" | "demo" | null>(null);
  const [selectedRole, setSelectedRole] = useState<(typeof DEMO_ROLES)[number]>(
    DEMO_ROLES[0]
  );

  const activeScenario =
    PREVIEW_SCENARIOS.find((s) => s.id === activeScenarioId) ?? PREVIEW_SCENARIOS[0];

  const navLinks = [
    { label: "Workflow", href: "#workflow" },
    { label: "Controls & Testing", href: "#controls-testing" },
    { label: "Security", href: "#security" },
    { label: "Roles", href: "#roles" },
    { label: "FAQ", href: "#faq" },
  ];

  function openLoginWithPersona(tab?: "otp" | "sso") {
    const query = new URLSearchParams({ persona: selectedRole.email });
    if (tab === "sso") query.set("tab", "sso");
    setPortalModal(null);
    router.push(`/login?${query.toString()}`);
  }

  return (
    <div className="flex min-h-screen w-full max-w-none flex-col overflow-x-clip bg-[#FAFAFA] text-slate-900 transition-colors duration-300 dark:bg-obsidian-950 dark:text-slate-100">
      {/* 1. Sticky Command Navbar */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/90 bg-white/90 backdrop-blur-md transition-colors dark:border-slate-800/90 dark:bg-obsidian-950/90">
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
              onClick={() => setPortalModal("demo")}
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
          <div className="space-y-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6 md:hidden dark:border-slate-800 dark:bg-obsidian-900">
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
                  setPortalModal("demo");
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
        {/* 2. Hero Section with 3D Backdrop & Interactive Control Assurance Card */}
        <section className="relative w-full overflow-hidden border-b border-slate-200/90 dark:border-slate-800/90">
          <RemediateHQHeroBackdrop isDark={isDark} />

          <div className="rhq-container relative z-10 py-10 sm:py-16 lg:py-20 xl:py-24">
            <div className="grid grid-cols-1 items-center gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Left Column: Value Proposition & CTAs */}
              <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-6">
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-xs font-medium text-slate-700 backdrop-blur-sm dark:border-slate-700/80 dark:bg-obsidian-900/90 dark:text-slate-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>NIST CSF 2.0 Aligned</span>
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">
                    PayBridge NG · GRC208
                  </span>
                </div>

                <h1 className="text-2xl font-semibold leading-[1.16] tracking-tight text-slate-900 sm:text-4xl lg:text-[42px] xl:text-[46px] dark:text-white">
                  Close the Loop on Control Evidence and Audit Readiness
                </h1>

                <p className="max-w-xl text-sm leading-relaxed text-slate-700 sm:text-base dark:text-slate-300">
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    RemediateHQ
                  </strong>{" "}
                  connects security controls, responsible owners, evidence requests, independent
                  effectiveness testing, and CAPA remediation in one auditable command center—built
                  for Nigerian FinTech assurance aligned with{" "}
                  <span className="font-mono font-medium text-slate-900 dark:text-emerald-300">
                    NIST CSF 2.0
                  </span>
                  .
                </p>

                <div className="flex flex-col items-stretch gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                  <Link
                    href="/login"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-3 text-xs font-semibold text-white transition hover:bg-slate-800 sm:w-auto sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                  >
                    Enter Assurance Portal
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setPortalModal("demo")}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white/95 px-5 py-3 text-xs font-medium text-slate-900 backdrop-blur-sm transition hover:bg-white sm:w-auto sm:text-sm dark:border-slate-700 dark:bg-obsidian-900/85 dark:text-white dark:hover:bg-obsidian-850"
                  >
                    Select Evaluation Role
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    Decoupled Evidence &amp; Effectiveness
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    Segregation of Duties Enforced (403)
                  </span>
                </div>
              </div>

              {/* Right Column: Interactive Glass Assurance Preview Card */}
              <div className="min-w-0 lg:col-span-6" id="controls-testing">
                <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xl shadow-slate-900/5 backdrop-blur-md sm:space-y-5 sm:p-6 dark:border-slate-800 dark:bg-obsidian-900/90 dark:shadow-black/40">
                  {/* Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3.5 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Live Control Assurance State
                      </span>
                    </div>
                    <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-300">
                      PayBridge NG · Q4 2026
                    </span>
                  </div>

                  {/* Interactive Scenario Switcher Tabs */}
                  <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1 sm:grid-cols-3 dark:border-slate-800 dark:bg-obsidian-950">
                    {PREVIEW_SCENARIOS.map((sc) => {
                      const isActive = sc.id === activeScenarioId;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setActiveScenarioId(sc.id)}
                          className={`flex items-center justify-center rounded-md px-2.5 py-2 text-center text-[11px] leading-tight font-medium whitespace-normal transition-colors ${
                            isActive
                              ? "border border-slate-300 bg-white text-slate-900 shadow-xs dark:border-slate-700 dark:bg-obsidian-850 dark:text-white"
                              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          }`}
                        >
                          {sc.tabLabel}
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Control Header */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          {activeScenario.controlId}
                        </span>
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          NIST {activeScenario.nistCode}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Owner:{" "}
                        <strong className="font-medium text-slate-900 dark:text-slate-100">
                          {activeScenario.owner}
                        </strong>
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      {activeScenario.controlTitle}
                    </h2>
                  </div>

                  {/* Decoupled Status Pills Grid */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-obsidian-950/90">
                      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Evidence Status
                      </span>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusPill value={activeScenario.evidenceStatus} />
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {activeScenario.versionTag}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-obsidian-950/90">
                      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Control Effectiveness
                      </span>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusPill value={activeScenario.effectivenessStatus} />
                        <Link
                          href={activeScenario.actionHref}
                          className="font-mono text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          {activeScenario.actionLabel} →
                        </Link>
                      </div>
                    </div>
                  </div>

                  {/* Explanation Callout */}
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-obsidian-950/80 dark:text-slate-300">
                    {activeScenario.explanation}
                  </p>

                  {/* Governance Footer Strip inside Card */}
                  <div className="flex flex-col justify-between gap-2 border-t border-slate-200 pt-3 text-[11px] sm:flex-row sm:items-center dark:border-slate-800">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      SoD: {activeScenario.sodNote}
                    </span>
                    <span className="shrink-0 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-slate-600 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-300">
                      {activeScenario.policyTag}
                    </span>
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
                Closed-Loop Assurance Workflow
              </span>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                Four disciplined stages from control definition to verified closure
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Every artifact, reviewer comment, test sample, and corrective action is linked in an
                append-only audit trail so reports reconcile 100% with underlying records.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2 2xl:grid-cols-4">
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
                      <span>Full actor &amp; timestamp attribution</span>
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
                  Enterprise Security &amp; Access Governance
                </span>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                  Edge-hardened authentication, strict session TTLs, and automated alerts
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
                  Role-Based Access Tiers &amp; Session Retention Policy
                </h3>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  Non-sliding server-enforced expiration · Zero backdoors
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
            onClick={() => setPortalModal(null)}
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
                    {portalModal === "signin"
                      ? "Sign In to RemediateHQ"
                      : "Select PayBridge NG Evaluation Role"}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Routes through Cloudflare Turnstile · OTP &amp; Google/Microsoft SSO
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPortalModal(null)}
                aria-label="Close role dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Choose Persona &amp; Enforceable Session TTL
              </p>
              <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                {DEMO_ROLES.map((role) => {
                  const active = selectedRole.email === role.email;
                  return (
                    <button
                      key={role.email}
                      type="button"
                      onClick={() => setSelectedRole(role)}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? "border-emerald-500/60 bg-emerald-50/70 text-slate-900 dark:bg-emerald-500/15 dark:text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-white dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-300 dark:hover:bg-slate-900"
                      }`}
                    >
                      <div className="text-xs font-semibold">{role.name}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {role.personaName}
                      </div>
                      <div className="mt-1 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {role.ttl}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-300">
                <span className="inline-flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  Authenticated Gate Required
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  /login?persona=…
                </span>
              </div>

              <button
                type="button"
                onClick={() => openLoginWithPersona("otp")}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
              >
                <Mail className="h-3.5 w-3.5" />
                Continue to /login as {selectedRole.personaName}
              </button>

              <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                <button
                  type="button"
                  onClick={() => openLoginWithPersona("sso")}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200 dark:hover:bg-obsidian-850"
                >
                  <Globe className="h-3.5 w-3.5 text-slate-400" />
                  Google SSO
                </button>
                <button
                  type="button"
                  onClick={() => openLoginWithPersona("sso")}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200 dark:hover:bg-obsidian-850"
                >
                  <Layers className="h-3.5 w-3.5 text-slate-400" />
                  Microsoft SSO
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
