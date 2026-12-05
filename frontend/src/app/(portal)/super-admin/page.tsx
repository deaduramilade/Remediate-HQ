"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  PowerOff,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  XCircle,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { AdminCommandRoom } from "@/components/admin/AdminCommandRoom";
import { ContactAliasesCard } from "@/components/admin/ContactAliasesCard";
import { DsarQueueCard } from "@/components/admin/DsarQueueCard";
import { RoleUpgradeQueueCard } from "@/components/admin/RoleUpgradeQueueCard";
import { AdminWorkCalendar } from "@/components/calendar/AdminWorkCalendar";
import { AdminAttendanceLogCard } from "@/components/presence/AdminAttendanceLogCard";
import { AdminPresenceBadge } from "@/components/presence/AdminPresenceBadge";
import { useTheme } from "@/components/theme/ThemeProvider";
import { PresenceCards } from "@/components/ui/presence-cards";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  decideBreakglassRequest,
  fetchCompromiseMonitoring,
  fetchDirectoryUsers,
  fetchSuperAdminGovernance,
  fetchSuperAdminSessions,
  GrcApiError,
  issueSuperAdminBreakglass,
  revokeSessionKillSwitch,
  toggleUserDpoDesignation,
  unlockCompromiseAccount,
  updateUserRoleSuperAdmin,
} from "@/lib/grc-client";
import type {
  ActiveSessionRead,
  BreakglassVoucherResponse,
  CompromiseMonitoringOverviewResponse,
  GovernanceStatusResponse,
  UserRole,
  UserSummary,
} from "@/types/grc";

const ALL_ROLES: UserRole[] = [
  "USER",
  "CONTROL_OWNER",
  "EVIDENCE_REVIEWER",
  "READ_ONLY_AUDITOR",
  "ADMIN",
  "SUPER_ADMIN",
];

export default function SuperAdminPage() {
  const { session, adminPresence, refreshAdminPresence } = usePortalSession();
  const { theme } = useTheme();
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [sessions, setSessions] = useState<ActiveSessionRead[]>([]);
  const [governance, setGovernance] = useState<GovernanceStatusResponse | null>(null);
  const [monitoring, setMonitoring] = useState<CompromiseMonitoringOverviewResponse | null>(null);
  const [issuedVoucher, setIssuedVoucher] = useState<BreakglassVoucherResponse | null>(null);
  const [rejectingReqId, setRejectingReqId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [roleDrafts, setRoleDrafts] = useState<Record<string, UserRole>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isSuperAdmin = session?.user.role === "SUPER_ADMIN";
  const isRestrictedRecovery = Boolean(session?.is_restricted_recovery);
  const presenceByUserId = new Map(
    (adminPresence?.admins ?? []).map((member) => [member.user_id, member])
  );

  const loadData = useCallback(async () => {
    if (!session || !isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [userList, sessList, govStatus, monitorData] = await Promise.all([
        fetchDirectoryUsers(),
        fetchSuperAdminSessions(),
        fetchSuperAdminGovernance(),
        fetchCompromiseMonitoring(),
      ]);
      setUsers(userList);
      setSessions(sessList);
      setGovernance(govStatus);
      setMonitoring(monitorData);
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Failed to load Super-Admin console."
      );
    } finally {
      setLoading(false);
    }
  }, [session, isSuperAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (session && !isSuperAdmin) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-50 p-6 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
        <div className="flex items-center gap-2 font-semibold">
          <Lock className="h-4 w-4" />
          403 Forbidden · SUPER_ADMIN Access Only
        </div>
        <p className="mt-2">
          Your active role (<span className="font-mono">{session.user.role}</span>) is not
          authorized to manage Admin elevations, active session kill-switches, or global edge
          security configuration.
        </p>
      </div>
    );
  }

  async function handleRoleChange(user: UserSummary) {
    const targetRole = roleDrafts[user.id] || user.role;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await updateUserRoleSuperAdmin(user.id, { role: targetRole });
      setFeedback(
        `Updated ${res.user.email} to ${res.user.role}. Immediately revoked ${res.revoked_sessions_count} existing session(s) to enforce strict TTL.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Role update failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDpoToggle(user: UserSummary) {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const nextState = !user.is_dpo;
      const updated = await toggleUserDpoDesignation(user.id, nextState);
      setFeedback(
        updated.is_dpo
          ? `Designated ${updated.full_name} as Data Protection Officer (DPO). They will receive DSAR alerts and can approve data releases.`
          : `Revoked Data Protection Officer (DPO) authority from ${updated.full_name}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to update DPO designation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleKillSession(sessionId: string) {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const revoked = await revokeSessionKillSwitch(sessionId);
      setFeedback(
        `Kill-switch revoked session ${revoked.session_id} for ${revoked.user_email} (${revoked.user_role}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to revoke session.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleIssueBreakglass(userId: string) {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const voucher = await issueSuperAdminBreakglass(userId, true);
      setIssuedVoucher(voucher);
      setFeedback(voucher.message);
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to issue break-glass voucher.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecideBreakglass(requestId: string, decision: "APPROVE" | "REJECT") {
    if (decision === "REJECT" && rejectReason.trim().length < 5) {
      setError("Provide a rejection reason (at least 5 characters).");
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await decideBreakglassRequest(requestId, {
        decision,
        send_email: true,
        decision_note: decision === "REJECT" ? rejectReason.trim() : undefined,
      });
      if ("voucher_code" in res) {
        setIssuedVoucher(res);
        setFeedback(res.message);
      } else {
        setFeedback(`Declined break-glass request for ${res.user_email} and notified the requester.`);
      }
      setRejectingReqId(null);
      setRejectReason("");
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to process break-glass request.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUnlockCompromise(userId: string) {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await unlockCompromiseAccount(userId);
      setFeedback(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to unlock account.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          Super-Admin · 30m Lock / 12h Cap
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Privileges, Sessions &amp; Policy
        </h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Role changes revoke active sessions immediately to enforce 30m / 12h limits.
        </p>
      </div>

      {feedback && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white p-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-obsidian-900">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          Loading Super-Admin controls...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Live Compromise Monitoring & Passkey Recovery Alerts */}
          {monitoring && (
            <section className="rounded-xl border border-amber-500/35 bg-white p-4 sm:p-5 dark:border-amber-500/25 dark:bg-obsidian-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Compromise Monitoring &amp; Dual-Control Break-Glass
                  </div>
                  <h2 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Pending Break-Glass ({monitoring.pending_breakglass_requests?.length ?? 0}) · Recovery Sessions ({monitoring.monitored_recovery_sessions.length}) · Locked ({monitoring.locked_accounts.length})
                  </h2>
                </div>
              </div>

              {issuedVoucher && (
                <div className="mt-3 rounded-lg border border-emerald-500/40 bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] font-semibold uppercase">
                    <span>
                      15-Minute Single-Use Break-Glass Voucher for {issuedVoucher.target_user_email}
                    </span>
                    {issuedVoucher.emailed_to_user && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-800 dark:text-emerald-300">
                        <Mail className="h-3 w-3" />
                        Emailed directly
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <code className="rounded bg-white px-2.5 py-1 font-mono text-sm font-bold text-slate-900 dark:bg-obsidian-950 dark:text-emerald-300">
                      {issuedVoucher.voucher_code}
                    </code>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard.writeText(issuedVoucher.voucher_code)}
                      className="rounded border border-emerald-500/40 px-2 py-1 font-mono text-[11px] font-semibold hover:bg-emerald-500/15"
                    >
                      Copy Voucher
                    </button>
                  </div>
                  <p className="mt-1 text-[11px]">{issuedVoucher.message}</p>
                </div>
              )}

              {(monitoring.pending_breakglass_requests?.length ?? 0) === 0 &&
              monitoring.monitored_recovery_sessions.length === 0 &&
              monitoring.locked_accounts.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  No pending break-glass requests, active Restricted Passkey Recovery sessions, or Compromise Lockdowns.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {(monitoring.pending_breakglass_requests ?? []).map((req) => {
                    const isSelf = session?.user.id === req.user_id;
                    const isRejecting = rejectingReqId === req.id;
                    return (
                      <div
                        key={req.id}
                        className="space-y-2 rounded-lg border border-emerald-500/35 bg-emerald-50/60 px-3.5 py-2.5 text-xs dark:bg-emerald-500/10"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              BREAK-GLASS REQUEST · {req.user_name}{" "}
                              <span className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
                                ({req.user_role})
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                              {req.user_email} · {req.device_label || "Unknown device"} ({req.client_ip || "unknown IP"})
                            </div>
                            {req.reason && (
                              <p className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
                                Note: {req.reason}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={submitting || isSelf || isRestrictedRecovery}
                              title={
                                isSelf
                                  ? "Segregation of Duties: cannot approve your own break-glass request"
                                  : "Approve & email 15-minute single-use voucher directly"
                              }
                              onClick={() => void handleDecideBreakglass(req.id, "APPROVE")}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                            >
                              <Mail className="h-3 w-3" />
                              Approve &amp; Email Voucher
                            </button>
                            <button
                              type="button"
                              disabled={submitting || isSelf || isRestrictedRecovery}
                              onClick={() => {
                                setRejectingReqId(isRejecting ? null : req.id);
                                setRejectReason("");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300"
                            >
                              <XCircle className="h-3 w-3" />
                              Reject
                            </button>
                          </div>
                        </div>
                        {isRejecting && (
                          <div className="flex flex-wrap items-center gap-2 border-t border-emerald-500/20 pt-2">
                            <input
                              type="text"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Mandatory rejection reason (min 5 chars)..."
                              className="h-8 flex-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              disabled={submitting || rejectReason.trim().length < 5}
                              onClick={() => void handleDecideBreakglass(req.id, "REJECT")}
                              className="h-8 rounded-lg bg-rose-700 px-3 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                            >
                              Confirm Reject
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {monitoring.monitored_recovery_sessions.map((ms) => {
                    const isSelf = session?.user.id === ms.user_id;
                    return (
                      <div
                        key={ms.session_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-50/60 px-3.5 py-2.5 text-xs dark:bg-amber-500/10"
                      >
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {ms.user_name}{" "}
                            <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
                              ({ms.user_role}) · RESTRICTED_RECOVERY (2h Cap)
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {ms.user_email} · Step-Up:{" "}
                            {ms.recovery_step_up_verified ? "Verified (Monitored)" : "Awaiting Layer 2"}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={submitting || isSelf || isRestrictedRecovery}
                            title={
                              isSelf
                                ? "Segregation of Duties: cannot issue break-glass voucher for yourself"
                                : "Issue 15-minute single-use break-glass voucher"
                            }
                            onClick={() => void handleIssueBreakglass(ms.user_id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-600/40 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50 dark:bg-obsidian-950 dark:text-amber-300"
                          >
                            <KeyRound className="h-3 w-3" />
                            Issue 15m Break-Glass
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleKillSession(ms.session_id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300"
                          >
                            <PowerOff className="h-3 w-3" />
                            Kill Session
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {monitoring.locked_accounts.map((la) => {
                    const isSelf = session?.user.id === la.user_id;
                    return (
                      <div
                        key={la.user_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-50 px-3.5 py-2.5 text-xs dark:bg-rose-500/10"
                      >
                        <div>
                          <div className="font-semibold text-rose-900 dark:text-rose-200">
                            LOCKED · {la.full_name} ({la.role})
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-rose-800/80 dark:text-rose-300">
                            {la.email} · {la.compromise_lock_reason || "Compromise lockdown"}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={submitting || isSelf || isRestrictedRecovery}
                          title={
                            isSelf
                              ? "Segregation of Duties: independent Super-Admin required to unlock"
                              : "Unlock account after compromise review"
                          }
                          onClick={() => void handleUnlockCompromise(la.user_id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                        >
                          <Unlock className="h-3 w-3" />
                          Independent Unlock
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Governance Policy Posture */}
          {governance && (
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs dark:border-slate-800 dark:bg-obsidian-900">
                <p className="text-slate-500">Cloudflare Turnstile</p>
                <p className="mt-1.5 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {governance.turnstile_mode}
                </p>
              </div>
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs dark:border-slate-800 dark:bg-obsidian-900">
                <p className="text-slate-500">Session Lock &amp; TTL Policy</p>
                <p className="mt-1.5 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {governance.standard_user_session_lock_minutes ?? 20}m User /{" "}
                  {governance.admin_session_lock_minutes ?? 30}m Admin Lock
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {governance.standard_user_session_ttl_hours}h User /{" "}
                  {governance.admin_session_ttl_hours}h Admin absolute cap
                </p>
              </div>
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs dark:border-slate-800 dark:bg-obsidian-900">
                <p className="text-slate-500">Email OTP Policy</p>
                <p className="mt-1.5 font-mono font-semibold">
                  {governance.email_otp_ttl_minutes}m TTL · {governance.email_otp_lockout_attempts}-strike lock
                </p>
              </div>
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs dark:border-slate-800 dark:bg-obsidian-900">
                <p className="text-slate-500">Passkey (FIDO2 / WebAuthn)</p>
                <p className="mt-1.5 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {governance.passkey_webauthn_enabled ? "Enabled" : "Unconfigured"}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  RP ID: {governance.webauthn_rp_id}
                </p>
              </div>
            </section>
          )}

          {/* Native PinUI Presence Cards for Live Admin & Super-Admin Work Flow */}
          <PresenceCards
            theme={theme}
            presence={adminPresence}
            loading={loading}
            onRefresh={() => void refreshAdminPresence()}
          />

          {/* Admin Privilege Promotion / Revocation */}
          <section className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
            <div className="border-b border-[#E5E7EB] px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Role &amp; Admin Privilege Governance ({users.length} Users)
              </h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950">
                <tr>
                  <th className="px-3 py-3 sm:px-5">User</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-5">Current Role</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-5">Specialty</th>
                  <th className="px-3 py-3 sm:px-5">Assign Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
                {users.map((u) => {
                  const presenceMember = presenceByUserId.get(u.id);
                  return (
                    <tr key={u.id}>
                      <td className="px-3 py-3 sm:px-5">
                        <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                          <span>{u.full_name}</span>
                          {presenceMember && (
                            <AdminPresenceBadge
                              status={presenceMember.status}
                              route={presenceMember.current_route}
                              compact
                            />
                          )}
                        </div>
                        <div className="break-all font-mono text-[11px] text-slate-500">{u.email}</div>
                        <div className="mt-1 font-mono text-[10px] text-slate-500 md:hidden dark:text-slate-400">
                          {u.role} · {u.domain_specialty || "General"}
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 font-mono font-semibold md:table-cell sm:px-5">{u.role}</td>
                      <td className="hidden px-3 py-3 text-slate-600 md:table-cell sm:px-5 dark:text-slate-400">
                        {u.domain_specialty || "—"}
                      </td>
                      <td className="px-3 py-3 sm:px-5">
                        {isRestrictedRecovery ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 font-mono text-[11px] font-medium text-amber-800 dark:text-amber-300">
                            <Lock className="h-3 w-3" />
                            Disabled in Recovery Mode
                          </span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={roleDrafts[u.id] || u.role}
                              onChange={(e) =>
                                setRoleDrafts((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value as UserRole,
                                }))
                              }
                              className="min-w-0 w-full max-w-[180px] rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 font-mono sm:w-auto dark:border-slate-700 dark:bg-obsidian-950"
                            >
                              {ALL_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleRoleChange(u)}
                              className="rounded-lg bg-slate-900 px-3 py-1 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
                            >
                              Apply
                            </button>
                            {(u.role === "ADMIN" || u.role === "SUPER_ADMIN") && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleDpoToggle(u)}
                                className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition disabled:opacity-50 ${
                                  u.is_dpo
                                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25 dark:text-emerald-300"
                                    : "border-[#E5E7EB] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-300"
                                }`}
                              >
                                {u.is_dpo ? "DPO Active" : "Assign DPO"}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {/* Role Upgrade & Access Provisioning Queue */}
          <RoleUpgradeQueueCard />

          {/* Data Privacy & DSAR Release Queue (Super-Admin + DPO) */}
          <DsarQueueCard />

          {/* Admin Command Room: Live Chat, Pinned Notes & Automated Work Tracker */}
          <AdminCommandRoom />

          {/* Unified Contact Aliases & Email Relay */}
          <ContactAliasesCard users={users} />

          {/* Active Sessions & Kill-Switch */}
          <section className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
            <div className="border-b border-[#E5E7EB] px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Server-Side Sessions &amp; Kill-Switch ({sessions.length} Total)
              </h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950">
                <tr>
                  <th className="px-3 py-3 sm:px-5">User &amp; Role</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-5">Provider</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-5">TTL Policy</th>
                  <th className="px-3 py-3 sm:px-5">State</th>
                  <th className="px-3 py-3 sm:px-5">Kill-Switch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
                {sessions.map((s) => {
                  const presenceMember = presenceByUserId.get(s.user_id);
                  return (
                    <tr key={s.session_id}>
                      <td className="px-3 py-3 sm:px-5">
                        <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                          <span>{s.user_name}</span>
                          {!s.is_revoked && presenceMember && (
                            <AdminPresenceBadge
                              status={presenceMember.status}
                              route={presenceMember.current_route}
                              compact
                            />
                          )}
                        </div>
                      <div className="break-all font-mono text-[11px] text-slate-500">
                        {s.user_email} · {s.user_role}
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-slate-500 md:hidden dark:text-slate-400">
                        {s.auth_provider} · {s.lock_policy_minutes ?? 20}m lock (
                        {Math.floor((s.lock_remaining_seconds ?? 0) / 60)}m left) ·{" "}
                        {s.ttl_policy_hours}h cap ({Math.floor(s.remaining_seconds / 60)}m left)
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 font-mono md:table-cell sm:px-5">{s.auth_provider}</td>
                    <td className="hidden px-3 py-3 font-mono md:table-cell sm:px-5">
                      <div>
                        {s.lock_policy_minutes ?? 20}m lock (
                        {Math.floor((s.lock_remaining_seconds ?? 0) / 60)}m left)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {s.ttl_policy_hours}h cap ({Math.floor(s.remaining_seconds / 60)}m left)
                      </div>
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      <StatusPill value={s.is_revoked ? "Rejected" : "Accepted"} className="hidden" />
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                          s.is_revoked
                            ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                            : s.is_locked
                              ? "border-amber-500/30 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
                              : "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                        }`}
                      >
                        {s.is_revoked
                          ? "Revoked / Expired"
                          : s.is_locked
                            ? "Locked (Turnstile)"
                            : "Active"}
                      </span>
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      {!s.is_revoked && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleKillSession(s.session_id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:bg-rose-500/10 dark:text-rose-300"
                        >
                          <PowerOff className="h-3 w-3" />
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <AdminWorkCalendar />
          <AdminAttendanceLogCard />
        </div>
      )}
    </div>
  );
}
