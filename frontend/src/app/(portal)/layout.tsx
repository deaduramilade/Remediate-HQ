"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  FileArchive,
  FileCheck2,
  FlaskConical,
  FolderPlus,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Menu,
  ScrollText,
  Settings2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { RhqLogo } from "@/components/brand/RhqLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";
import { AdminPresenceBadge } from "@/components/presence/AdminPresenceBadge";
import { AdminPresenceCornerBanner } from "@/components/presence/AdminPresenceCornerBanner";
import { NotificationBellDropdown } from "@/components/ui/NotificationBellDropdown";
import {
  PortalSessionProvider,
  usePortalSession,
} from "@/components/auth/PortalSessionProvider";
import { PrivacyConsentModal } from "@/components/auth/PrivacyConsentModal";
import { RecoveryStepUpGate } from "@/components/auth/RecoveryStepUpGate";
import { SessionLockedGate } from "@/components/auth/SessionLockedGate";
import { fetchMessagesOverview } from "@/lib/grc-client";
import type { UserRole } from "@/types/grc";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  allowDpo?: boolean;
}

const GRC_OPERATIONAL_ROLES: UserRole[] = [
  "CONTROL_OWNER",
  "EVIDENCE_REVIEWER",
  "READ_ONLY_AUDITOR",
  "ADMIN",
  "SUPER_ADMIN",
];

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/cases", label: "Cases", icon: FolderPlus },
  { href: "/messages", label: "Messages", icon: Mail },
  { href: "/controls", label: "Controls Library", icon: Shield, roles: GRC_OPERATIONAL_ROLES },
  { href: "/evidence", label: "Evidence Vault", icon: FileCheck2, roles: GRC_OPERATIONAL_ROLES },
  { href: "/testing", label: "Control Testing", icon: FlaskConical, roles: GRC_OPERATIONAL_ROLES },
  { href: "/findings", label: "Findings & CAPA", icon: AlertTriangle, roles: GRC_OPERATIONAL_ROLES },
  { href: "/reports", label: "Reports", icon: BarChart3, roles: GRC_OPERATIONAL_ROLES },
  { href: "/audit-log", label: "Audit Log", icon: ScrollText, roles: GRC_OPERATIONAL_ROLES },
  {
    href: "/dsar",
    label: "Data Requests",
    icon: FileArchive,
    roles: ["ADMIN", "SUPER_ADMIN"],
    allowDpo: true,
  },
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
  { href: "/settings", label: "Settings", icon: SlidersHorizontal },
];

function formatLockTimer(seconds: number): string {
  if (seconds <= 0) return "Locked";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function formatAbsoluteTtl(remainingSeconds: number): string {
  const hrs = Math.floor(remainingSeconds / 3600);
  const mins = Math.floor((remainingSeconds % 3600) / 60);
  return `${hrs}h ${mins}m cap`;
}

function PortalShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    session,
    isLoading,
    lockRemainingSeconds,
    absoluteRemainingSeconds,
    isSessionLocked,
    adminPresence,
    refreshSession,
    updateSessionSnapshot,
    resumeSession,
    signOut,
  } = usePortalSession();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);

  useEffect(() => {
    if (!session || isSessionLocked) return;
    let active = true;
    const syncUnread = () => {
      fetchMessagesOverview()
        .then((res) => {
          if (active) setUnreadMessages(res.unread_count ?? 0);
        })
        .catch(() => {
          // Non-blocking badge sync
        });
    };
    syncUnread();
    const intervalId = window.setInterval(syncUnread, 60_000);
    const onUpdated = () => syncUnread();
    window.addEventListener("rhq:messages-updated", onUpdated);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("rhq:messages-updated", onUpdated);
    };
  }, [session, isSessionLocked, pathname]);

  const lockColorClass = isSessionLocked
    ? "text-rose-600 dark:text-rose-400"
    : lockRemainingSeconds <= 180
      ? "text-amber-600 dark:text-amber-300"
      : "text-emerald-600 dark:text-emerald-400";

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (!item.roles) return true;
    if (!session) return false;
    if (item.allowDpo && session.user.is_dpo) return true;
    return item.roles.includes(session.user.role);
  });

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  // Guide newly registered accounts straight to /settings until their first passkey is enrolled
  useEffect(() => {
    if (
      session &&
      !isSessionLocked &&
      session.user.requires_passkey_enrollment &&
      pathname !== "/settings"
    ) {
      router.replace("/settings?enroll_passkey=1");
    }
  }, [session, isSessionLocked, pathname, router]);

  // Enforce strict login redirect for any unauthenticated or expired session (never render sidebar/portal shell)
  useEffect(() => {
    if (!isLoading && !session) {
      const nextParam = pathname && pathname.startsWith("/") ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${nextParam}`);
    }
  }, [isLoading, session, pathname, router]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  async function handleSignOut() {
    await signOut();
    router.push("/login");
  }

  if (isLoading || !session) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-transparent px-4 text-slate-900 dark:text-slate-100">
        <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-white/95 px-5 py-3.5 text-xs font-medium text-slate-700 shadow-lg backdrop-blur-md dark:border-slate-800 dark:bg-obsidian-900/90 dark:text-slate-200">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          {isLoading ? "Verifying session..." : "Redirecting to sign in..."}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip bg-transparent text-slate-900 dark:text-slate-100">
      {/* Persistent Command-Center Sidebar (PC & Widescreen) */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[#E5E7EB] bg-white/95 backdrop-blur-xl lg:sticky lg:top-0 lg:flex lg:h-dvh lg:overflow-y-auto xl:w-64 dark:border-white/[0.10] dark:bg-[#0A0A0D]/75">
        <div className="flex h-16 items-center border-b border-[#E5E7EB] px-4 dark:border-white/[0.10]">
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
                <span className="flex-1">{item.label}</span>
                {item.href === "/messages" && unreadMessages > 0 && (
                  <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-obsidian-950">
                    {unreadMessages > 99 ? "99+" : unreadMessages}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#E5E7EB] p-3 dark:border-slate-800">
          <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-[11px] dark:border-slate-800 dark:bg-obsidian-950">
            <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
              <Lock className={`h-3 w-3 ${session ? lockColorClass : "text-emerald-500"}`} />
              {session
                ? isSessionLocked
                  ? "Session Locked (Turnstile)"
                  : `${session.lock_policy_minutes || 20}m Check · ${formatLockTimer(lockRemainingSeconds)}`
                : "Session Policy"}
            </div>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              {session
                ? `${session.user.role} · ${formatAbsoluteTtl(absoluteRemainingSeconds)} (${session.ttl_policy_hours}h max)`
                : "20m User / 30m Admin Lock · 24h/12h Cap"}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile & Tablet Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Portal Navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-[#E5E7EB] bg-white shadow-2xl dark:border-slate-800 dark:bg-obsidian-900">
            <div className="flex h-16 items-center justify-between border-b border-[#E5E7EB] px-4 dark:border-slate-800">
              <Link href="/" onClick={() => setMobileNavOpen(false)}>
                <RhqLogo />
              </Link>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg border border-[#E5E7EB] p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-obsidian-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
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
                  <Lock className={`h-3 w-3 ${session ? lockColorClass : "text-emerald-500"}`} />
                  {session
                    ? isSessionLocked
                      ? "Session Locked (Turnstile)"
                      : `${session.lock_policy_minutes || 20}m Check · ${formatLockTimer(lockRemainingSeconds)}`
                    : "Session Policy"}
                </div>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  {session
                    ? `${session.user.full_name} · ${formatAbsoluteTtl(absoluteRemainingSeconds)}`
                    : "20m User / 30m Admin Lock · 24h/12h Cap"}
                </p>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex w-full min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 w-full border-b border-[#E5E7EB] bg-white/90 backdrop-blur-xl dark:border-white/[0.10] dark:bg-[#0A0A0D]/75">
          <div className="rhq-container flex h-16 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-slate-700 transition hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
              >
                <Menu className="h-4 w-4" />
              </button>
              <Link href="/" className="shrink-0 lg:hidden">
                <RhqLogo compact />
              </Link>
              <span className="hidden truncate font-mono text-xs text-slate-500 sm:inline dark:text-slate-400">
                TENANT: <strong className="text-slate-800 dark:text-slate-200">PayBridge NG</strong>
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
              {session &&
                !isSessionLocked &&
                (session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN") &&
                adminPresence && (
                  <Link
                    href={session.user.role === "SUPER_ADMIN" ? "/super-admin" : "/admin"}
                    className="hidden sm:inline-flex"
                    title="View live Admin & Super-Admin presence board"
                  >
                    <AdminPresenceBadge
                      status={adminPresence.online_count > 0 ? "online" : "offline"}
                      compact
                      label={`${adminPresence.online_count}/${adminPresence.total_admins} Online`}
                    />
                  </Link>
                )}

              {session && (
                <Link
                  href="/settings"
                  title="Account & Session Settings"
                  className="hidden items-center gap-2 rounded-full border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1 text-[11px] transition hover:border-emerald-500/40 md:inline-flex dark:border-slate-700 dark:bg-obsidian-900"
                >
                  {!isSessionLocked &&
                    (session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN") && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    )}
                  <Clock className={`h-3.5 w-3.5 ${lockColorClass}`} />
                  <span className="max-w-[130px] truncate font-medium text-slate-800 xl:max-w-[200px] dark:text-slate-100">
                    {session.user.full_name}
                  </span>
                  <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {session.user.role}
                  </span>
                  <span className={`font-mono text-[10px] font-semibold ${lockColorClass}`}>
                    {formatLockTimer(lockRemainingSeconds)}
                  </span>
                  <span className="hidden font-mono text-[10px] text-slate-500 xl:inline dark:text-slate-400">
                    · {formatAbsoluteTtl(absoluteRemainingSeconds)}
                  </span>
                </Link>
              )}

              {session && (
                <NotificationBellDropdown
                  userId={session.user.id}
                  userRole={session.user.role}
                  disabled={
                    isSessionLocked ||
                    Boolean(session.is_restricted_recovery && !session.recovery_step_up_verified)
                  }
                />
              )}

              <ThemeToggle />

              {session ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:px-3 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              ) : (
                <Link
                  href="/login"
                  className="whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Mobile & Tablet Quick Route Bar */}
        {session && (
          <div className="flex w-full gap-1.5 overflow-x-auto border-b border-[#E5E7EB] bg-white px-[0.2cm] py-2 lg:hidden dark:border-slate-800 dark:bg-obsidian-900">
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

        <main className="w-full min-w-0 flex-1 py-4 sm:py-5">
          <div className="rhq-container">
            {session.requires_recovery_step_up ? (
              <RecoveryStepUpGate
                session={session}
                onVerified={(updated) => {
                  updateSessionSnapshot(updated);
                }}
                onCompromiseLocked={() => refreshSession({ silent: true })}
                onSignOut={handleSignOut}
              />
            ) : isSessionLocked ? (
              <SessionLockedGate
                session={session}
                absoluteRemainingSeconds={absoluteRemainingSeconds}
                onResume={resumeSession}
                onSessionExpired={() => refreshSession({ silent: true })}
                onSignOut={handleSignOut}
              />
            ) : (
              <>
                {session.is_restricted_recovery && (
                  <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                        RESTRICTED RECOVERY MODE (2h MAX CAP) · ACTIVE COMPROMISE MONITORING
                      </span>
                      <span className="font-mono text-[11px]">
                        Super-Admins Alerted
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed">
                      You signed in via Email OTP on a passkey-protected account. Role-management
                      controls are disabled in this session; any unauthorized role-tampering
                      attempt will immediately lock this account and terminate all sessions.
                    </p>
                  </div>
                )}
                {children}
              </>
            )}
          </div>
        </main>

        <AssuranceDisclaimerFooter />
        <AdminPresenceCornerBanner />
        {!isSessionLocked &&
          !session.requires_recovery_step_up &&
          !session.user.requires_passkey_enrollment &&
          session.user.requires_privacy_consent && (
            <PrivacyConsentModal
              session={session}
              onSigned={async () => {
                await refreshSession({ silent: true });
              }}
            />
          )}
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
