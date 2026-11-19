"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Clock,
  FileCheck2,
  FlaskConical,
  LayoutDashboard,
  Lock,
  ScrollText,
  Settings2,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { RhqLogo } from "@/components/brand/RhqLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/controls", label: "Controls Library", icon: Shield },
  { href: "/evidence", label: "Evidence Vault", icon: FileCheck2 },
  { href: "/testing", label: "Control Testing", icon: FlaskConical },
  { href: "/findings", label: "Findings & CAPA", icon: AlertTriangle },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/audit-log", label: "Audit Log", icon: ScrollText },
  { href: "/admin", label: "Admin Console", icon: Settings2 },
  { href: "/super-admin", label: "Super-Admin", icon: ShieldCheck },
];

export default function PortalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] text-slate-900 dark:bg-obsidian-950 dark:text-slate-100">
      {/* Persistent Command-Center Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex h-16 items-center border-b border-slate-200 px-4 dark:border-slate-800">
          <Link href="/">
            <RhqLogo />
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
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

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] dark:border-slate-800 dark:bg-obsidian-950">
            <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
              <Lock className="h-3 w-3 text-emerald-500" />
              Session Policy
            </div>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              24h Standard · 12h Admin Strict
            </p>
          </div>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/85 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-obsidian-950/85">
          <div className="flex items-center gap-3">
            <Link href="/" className="lg:hidden">
              <RhqLogo compact />
            </Link>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              TENANT: <strong className="text-slate-800 dark:text-slate-200">PayBridge NG</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600 sm:inline-flex dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-300">
              <Clock className="h-3 w-3 text-emerald-500" />
              Auth Required (Step 2)
            </span>
            <ThemeToggle />
            <Link
              href="/login"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
            >
              Sign In
            </Link>
          </div>
        </header>

        {/* Mobile Quick Route Bar */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 lg:hidden dark:border-slate-800 dark:bg-obsidian-900">
          {NAV_ITEMS.map((item) => {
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

        <main className="flex-1 p-4 sm:p-6">{children}</main>

        <AssuranceDisclaimerFooter />
      </div>
    </div>
  );
}
