"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  FileCheck2,
  FlaskConical,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  ScrollText,
  Settings2,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { RhqLogo } from "@/components/brand/RhqLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";
import {
  PortalSessionProvider,
  usePortalSession,
} from "@/components/auth/PortalSessionProvider";
import type { UserRole } from "@/types/grc";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/controls", label: "Controls Library", icon: Shield },
  { href: "/evidence", label: "Evidence Vault", icon: FileCheck2 },
  { href: "/testing", label: "Control Testing", icon: FlaskConical },
  { href: "/findings", label: "Findings & CAPA", icon: AlertTriangle },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/audit-log", label: "Audit Log", icon: ScrollText },
  {
    href: "/admin",
    label: "Admin Console",
    icon: Settings2,
    roles: ["ADMIN", "SUPER_ADMIN"],
  },
  {
    href: "/super-admin",
    label: "Super-Admin",
    icon: ShieldCheck,
    roles: ["SUPER_ADMIN"],
  },
];

const PAYBRIDGE_ACCOUNTS = [
  { email: "adaeze.okafor@paybridge.ng", role: "CONTROL_OWNER (24h)" },
  { email: "tunde.bakare@paybridge.ng", role: "EVIDENCE_REVIEWER (24h)" },
  { email: "kemi.folarin@paybridge.ng", role: "READ_ONLY_AUDITOR (24h)" },
  { email: "dolapo.johnson@paybridge.ng", role: "ADMIN (12h Strict)" },
  { email: "samuel.okunribido@paybridge.ng", role: "SUPER_ADMIN (12h Strict)" },
];

function formatRemainingTtl(remainingSeconds: number): string {
  const hrs = Math.floor(remainingSeconds / 3600);
  const mins = Math.floor((remainingSeconds % 3600) / 60);
  return `${hrs}h ${mins}m left`;
}

function PortalShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, isLoading, signOut } = usePortalSession();

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (!item.roles) return true;
    return session ? item.roles.includes(session.user.role) : false;
  });

  async function handleSignOut() {
    await signOut();
    router.push("/login");
  }

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] text-slate-900 dark:bg-obsidian-950 dark:text-slate-100">
      {/* Persistent Command-Center Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[#E5E7EB] bg-white lg:flex dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex h-16 items-center border-b border-[#E5E7EB] px-4 dark:border-slate-800">
          <Link href="/">
            <RhqLogo />
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                  isActive
                    ? "bg-slate-900 text-white dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-obsidian-850 dark:hover:text-slate-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#E5E7EB] p-3 dark:border-slate-800">
          <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-[11px] dark:border-slate-800 dark:bg-obsidian-950">
            <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
              <Lock className="h-3 w-3 text-emerald-500" />
              {session ? `${session.ttl_policy_hours}h Non-Sliding TTL` : "Session Policy"}
            </div>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              {session
                ? `${session.user.role} · ${formatRemainingTtl(session.remaining_seconds)}`
                : "24h Standard · 12h Admin Strict"}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E5E7EB] bg-white/90 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-obsidian-950/90">
          <div className="flex items-center gap-3">
            <Link href="/" className="lg:hidden">
              <RhqLogo compact />
            </Link>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              TENANT: <strong className="text-slate-800 dark:text-slate-200">PayBridge NG</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {session && (
              <div className="hidden items-center gap-2 rounded-full border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1 text-[11px] sm:inline-flex dark:border-slate-700 dark:bg-obsidian-900">
                <Clock className="h-3.5 w-3.5 text-emerald-500" />
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  {session.user.full_name}
                </span>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {session.user.role}
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {session.ttl_policy_hours}h ({formatRemainingTtl(session.remaining_seconds)})
                </span>
              </div>
            )}

            <ThemeToggle />

            {session ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            ) : (
              <Link
                href="/login"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
              >
                Sign In
              </Link>
            )}
          </div>
        </header>

        {/* Mobile Quick Route Bar */}
        {session && (
          <div className="flex gap-1.5 overflow-x-auto border-b border-[#E5E7EB] bg-white px-4 py-2 lg:hidden dark:border-slate-800 dark:bg-obsidian-900">
            {visibleNavItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    isActive
                      ? "bg-slate-900 text-white dark:bg-emerald-500/20 dark:text-emerald-300"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6">
          {isLoading ? (
            <div className="flex min-h-[50vh] items-center justify-center">
              <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-white px-5 py-3 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                Validating active non-sliding session...
              </div>
            </div>
          ) : !session ? (
            <div className="mx-auto mt-8 max-w-2xl rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-obsidian-900">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-700 dark:text-amber-300">
                <Lock className="h-3 w-3" />
                401 · Authentication Required
              </div>
              <h1 className="mt-3 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Sign in to access PayBridge NG compliance workflows
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                RemediateHQ enforces authenticated sessions across all GRC modules—no unauthenticated
                bypasses exist. Authenticate via Cloudflare Turnstile + Passwordless Email OTP or
                Google/Microsoft SSO on <span className="font-mono">/login</span>.
              </p>

              <div className="mt-5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 dark:border-slate-800 dark:bg-obsidian-950">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  PayBridge NG Evaluation Accounts (Email OTP)
                </p>
                <div className="mt-2.5 space-y-1.5 font-mono text-xs">
                  {PAYBRIDGE_ACCOUNTS.map((acct) => (
                    <div
                      key={acct.email}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-obsidian-900"
                    >
                      <span className="text-slate-800 dark:text-slate-200">{acct.email}</span>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        {acct.role}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex justify-end">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                >
                  Proceed to /login
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            children
          )}
        </main>

        <AssuranceDisclaimerFooter />
      </div>
    </div>
  );
}

export default function PortalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <PortalSessionProvider>
      <PortalShellInner>{children}</PortalShellInner>
    </PortalSessionProvider>
  );
}
