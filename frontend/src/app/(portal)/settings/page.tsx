"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Fingerprint,
  KeyRound,
  Laptop,
  Loader2,
  Moon,
  PowerOff,
  RefreshCw,
  Save,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { PrivacyDataRightsPanel } from "@/components/settings/PrivacyDataRightsPanel";
import { RoleUpgradeRequestCard } from "@/components/settings/RoleUpgradeRequestCard";
import { AdminAttendanceLogCard } from "@/components/presence/AdminAttendanceLogCard";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  AuthApiError,
  deleteMyPasskey,
  fetchAdminWorkTime,
  fetchMyLoginSessions,
  fetchMyPasskeys,
  fetchRecoveryCodeStatus,
  regenerateRecoveryCodes,
  revokeMyLoginSession,
  updateAccountSettings,
} from "@/lib/auth-client";
import {
  formatWebAuthnError,
  isWebAuthnSupported,
  registerBrowserPasskey,
} from "@/lib/webauthn-client";
import {
  playSignInCue,
  playSignOutCue,
  playSignUpCue,
  setSoundEnabled as storeLocalSoundEnabled,
} from "@/lib/sound-cues";
import type {
  AdminWorkTimeResponse,
  PasskeyCredentialRead,
  RecoveryCodeStatusResponse,
  UserSessionSummaryRead,
} from "@/types/grc";

type SettingsTab = "account" | "preferences" | "sessions";

function formatHoursMinutes(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

function formatShortRemaining(seconds: number): string {
  if (seconds <= 0) return "Expired";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export default function SettingsPage() {
  const router = useRouter();
  const {
    session,
    lockRemainingSeconds,
    absoluteRemainingSeconds,
    workTimerState,
    refreshSession,
    updateSessionSnapshot,
    signOut,
  } = usePortalSession();
  const { theme, setTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<SettingsTab>("account");

  // Account identity state
  const [fullName, setFullName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // User preference state
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [emailLoginAlerts, setEmailLoginAlerts] = useState(true);
  const [emailTaskAlerts, setEmailTaskAlerts] = useState(true);
  const [adminPresenceBanners, setAdminPresenceBanners] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Login sessions tracker state
  const [sessions, setSessions] = useState<UserSessionSummaryRead[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Private Admin / Super-Admin work-time state (profile-only)
  const [workTime, setWorkTime] = useState<AdminWorkTimeResponse | null>(null);
  const [workTimeLoading, setWorkTimeLoading] = useState(false);

  // FIDO2 / WebAuthn Passkeys state (owner-only)
  const [passkeys, setPasskeys] = useState<PasskeyCredentialRead[]>([]);
  const [passkeysLoading, setPasskeysLoading] = useState(true);
  const [passkeyDeviceName, setPasskeyDeviceName] = useState("");
  const [registeringPasskey, setRegisteringPasskey] = useState(false);
  const [deletingPasskeyId, setDeletingPasskeyId] = useState<string | null>(null);
  const [passkeySupported, setPasskeySupported] = useState(true);
  const [recoveryStatus, setRecoveryStatus] = useState<RecoveryCodeStatusResponse | null>(null);
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);
  const [regeneratingCodes, setRegeneratingCodes] = useState(false);
  const [passkeyModalDismissed, setPasskeyModalDismissed] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isPrivileged = Boolean(
    session &&
      (session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN")
  );

  useEffect(() => {
    if (!session) return;
    setFullName(session.user.full_name);
    setSoundEnabled(session.user.sound_enabled !== false);
    setEmailLoginAlerts(session.user.email_login_alerts !== false);
    setEmailTaskAlerts(session.user.email_task_alerts !== false);
    setAdminPresenceBanners(session.user.admin_presence_banners !== false);
  }, [session]);

  const loadSessions = useCallback(async () => {
    if (!session) return;
    setSessionsLoading(true);
    try {
      const list = await fetchMyLoginSessions();
      setSessions(list);
    } catch (err) {
      setError(
        err instanceof AuthApiError ? err.message : "Failed to load login sessions."
      );
    } finally {
      setSessionsLoading(false);
    }
  }, [session?.session_id]);

  const loadWorkTime = useCallback(async () => {
    if (!session || !isPrivileged) return;
    setWorkTimeLoading(true);
    try {
      const stats = await fetchAdminWorkTime();
      setWorkTime(stats);
    } catch {
      // Quietly omit if session locked/expired
    } finally {
      setWorkTimeLoading(false);
    }
  }, [session?.session_id, isPrivileged]);

  const loadPasskeys = useCallback(async () => {
    if (!session) return;
    setPasskeysLoading(true);
    try {
      const [list, recStatus] = await Promise.all([
        fetchMyPasskeys(),
        fetchRecoveryCodeStatus().catch(() => null),
      ]);
      setPasskeys(list);
      if (recStatus) setRecoveryStatus(recStatus);
    } catch {
      // Quietly omit if session locked/expired
    } finally {
      setPasskeysLoading(false);
    }
  }, [session?.session_id]);

  useEffect(() => {
    setPasskeySupported(isWebAuthnSupported());
  }, []);

  useEffect(() => {
    void loadSessions();
    void loadWorkTime();
    void loadPasskeys();
  }, [loadSessions, loadWorkTime, loadPasskeys]);

  async function handleRegisterPasskey(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setRegisteringPasskey(true);
    try {
      const created = await registerBrowserPasskey(passkeyDeviceName.trim() || undefined);
      setPasskeyDeviceName("");
      if (created.recovery_codes && created.recovery_codes.length > 0) {
        setFreshRecoveryCodes(created.recovery_codes);
      }
      setFeedback(`Passkey "${created.device_name}" enrolled. Security alert dispatched and passwordless sign-in enabled.`);
      await Promise.all([loadPasskeys(), refreshSession({ silent: true })]);
    } catch (err) {
      setError(formatWebAuthnError(err));
    } finally {
      setRegisteringPasskey(false);
    }
  }

  async function handleRegenerateRecoveryCodes() {
    setError(null);
    setFeedback(null);
    setRegeneratingCodes(true);
    try {
      const res = await regenerateRecoveryCodes();
      setFreshRecoveryCodes(res.recovery_codes);
      setFeedback(res.message);
      await loadPasskeys();
    } catch (err) {
      setError(
        err instanceof AuthApiError ? err.message : "Failed to regenerate recovery codes."
      );
    } finally {
      setRegeneratingCodes(false);
    }
  }

  async function handleDeletePasskey(item: PasskeyCredentialRead) {
    setError(null);
    setFeedback(null);
    setDeletingPasskeyId(item.id);
    try {
      await deleteMyPasskey(item.id);
      setFeedback(`Passkey "${item.device_name}" revoked. Security alert dispatched.`);
      await Promise.all([loadPasskeys(), refreshSession({ silent: true })]);
    } catch (err) {
      setError(err instanceof AuthApiError ? err.message : "Failed to remove passkey.");
    } finally {
      setDeletingPasskeyId(null);
    }
  }

  async function handleSaveAccountName(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (trimmed.length < 2) {
      setError("Display name must be at least 2 characters.");
      return;
    }
    setSavingProfile(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await updateAccountSettings({ full_name: trimmed });
      updateSessionSnapshot(updated);
      setFeedback(`Updated account display name to "${updated.user.full_name}".`);
    } catch (err) {
      setError(
        err instanceof AuthApiError ? err.message : "Failed to update account name."
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSavePreferences(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingPrefs(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await updateAccountSettings({
        sound_enabled: soundEnabled,
        email_login_alerts: emailLoginAlerts,
        email_task_alerts: emailTaskAlerts,
        admin_presence_banners: adminPresenceBanners,
      });
      storeLocalSoundEnabled(soundEnabled);
      updateSessionSnapshot(updated);
      setFeedback("Saved user audio, email, and banner preferences.");
    } catch (err) {
      setError(
        err instanceof AuthApiError ? err.message : "Failed to save preferences."
      );
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleRevokeSession(target: UserSessionSummaryRead) {
    setRevokingId(target.session_id);
    setError(null);
    setFeedback(null);
    try {
      if (target.is_current) {
        await signOut();
        router.push("/login");
        return;
      }
      await revokeMyLoginSession(target.session_id);
      setFeedback(`Terminated session (${target.auth_provider} · ${target.device_summary}).`);
      await loadSessions();
    } catch (err) {
      setError(
        err instanceof AuthApiError ? err.message : "Failed to terminate session."
      );
    } finally {
      setRevokingId(null);
    }
  }

  if (!session) return null;

  const showCenteredPasskeyModal =
    !passkeyModalDismissed &&
    (Boolean(session.user.requires_passkey_enrollment) ||
      Boolean(freshRecoveryCodes && freshRecoveryCodes.length > 0));

  return (
    <div className="space-y-6">
      {/* Centered Passkey Enrollment & Recovery Codes Modal */}
      {showCenteredPasskeyModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enroll Device Passkey"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl sm:p-6 dark:border-white/[0.14] dark:bg-[#0D1017]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <Fingerprint className="h-3.5 w-3.5" />
                  {freshRecoveryCodes ? "Passkey Enrolled · Save Recovery Codes" : "Device Passkey Setup"}
                </div>
                <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-white">
                  {freshRecoveryCodes
                    ? "Save Your 8 Single-Use Recovery Codes"
                    : "Enroll Your Device Passkey"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {freshRecoveryCodes
                    ? "Store these codes offline now. They are shown only once and protect your account if you ever lose this device."
                    : "Bind Windows Hello, Touch ID, Face ID, or Android Passkey to this account for instant passwordless sign-in."}
                </p>
              </div>
              {!session.user.requires_passkey_enrollment && (
                <button
                  type="button"
                  onClick={() => {
                    setFreshRecoveryCodes(null);
                    setPasskeyModalDismissed(true);
                  }}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-obsidian-850"
                >
                  Close
                </button>
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {freshRecoveryCodes && freshRecoveryCodes.length > 0 ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {freshRecoveryCodes.map((code) => (
                    <code
                      key={code}
                      className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1.5 text-center font-mono text-xs font-semibold text-slate-900 dark:border-slate-800 dark:bg-obsidian-950 dark:text-emerald-300"
                    >
                      {code}
                    </code>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard.writeText(freshRecoveryCodes.join("\n"))
                    }
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 font-mono text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                  >
                    Copy All 8 Codes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFreshRecoveryCodes(null);
                      setPasskeyModalDismissed(true);
                    }}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                  >
                    I Saved Them · Continue
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRegisterPasskey} className="space-y-3">
                <input
                  type="text"
                  value={passkeyDeviceName}
                  onChange={(e) => setPasskeyDeviceName(e.target.value)}
                  placeholder="Device label (e.g., Windows Laptop, MacBook Touch ID, iPhone)"
                  maxLength={100}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={registeringPasskey || !passkeySupported}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                >
                  {registeringPasskey ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <KeyRound className="h-4 w-4" />
                  )}
                  Register Device Passkey
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Account, Preferences &amp; Session Tracker
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {session.user.full_name}
          </h1>
          <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
            {session.user.email} · {session.user.role} ·{" "}
            {session.lock_policy_minutes}m Turnstile / {session.ttl_policy_hours}h Cap
          </p>
        </div>

        {/* Sub-view Tab Switcher */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="grid grid-cols-3 gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-1 text-xs dark:border-slate-800 dark:bg-obsidian-950"
        >
          {(
            [
              ["account", "Account"],
              ["preferences", "User Settings"],
              ["sessions", `Sessions (${sessions.filter((s) => !s.is_revoked).length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                activeTab === id
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80 dark:bg-obsidian-850 dark:text-slate-50 dark:ring-slate-700"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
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

      {/* TAB 1: Account Settings & Private Admin Work-Time Profile */}
      {activeTab === "account" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-6 dark:border-slate-800 dark:bg-obsidian-900">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <User className="h-4 w-4 text-emerald-500" />
                Account Profile &amp; Display Name
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Edit how your name appears in assignments, evidence reviews, and audit logs.
              </p>

              <form onSubmit={handleSaveAccountName} className="mt-4 space-y-3 text-xs">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Account Display Name
                  </span>
                  <input
                    required
                    minLength={2}
                    maxLength={150}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your display name"
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 dark:border-slate-800 dark:bg-obsidian-950">
                    <span className="block font-mono text-[10px] uppercase text-slate-500">
                      Email (Locked)
                    </span>
                    <span className="break-all font-mono text-xs text-slate-800 dark:text-slate-200">
                      {session.user.email}
                    </span>
                  </div>
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 dark:border-slate-800 dark:bg-obsidian-950">
                    <span className="block font-mono text-[10px] uppercase text-slate-500">
                      Assigned Role
                    </span>
                    <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {session.user.role}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingProfile || fullName.trim().length < 2}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                >
                  {savingProfile ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Account Name
                </button>
              </form>
            </section>

            {/* Current Session & Policy Card */}
            <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-6 dark:border-slate-800 dark:bg-obsidian-900">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Shield className="h-4 w-4 text-emerald-500" />
                Active Session &amp; Specialty
              </h2>
              <div className="mt-4 space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 font-mono text-xs dark:border-slate-800 dark:bg-obsidian-950">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Domain Specialty</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {session.user.domain_specialty || "General"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Auth Provider</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {session.auth_provider}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Turnstile Check Countdown</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {Math.floor(lockRemainingSeconds / 60)}m{" "}
                    {String(lockRemainingSeconds % 60).padStart(2, "0")}s ({session.lock_policy_minutes}m)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Strict Non-Sliding Cap</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {formatHoursMinutes(absoluteRemainingSeconds)} left ({session.ttl_policy_hours}h max)
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* FIDO2 / WebAuthn Passkeys Management Card */}
          <section
            className={`rounded-xl border bg-white p-4 sm:p-5 dark:bg-obsidian-900 ${
              session.user.requires_passkey_enrollment
                ? "border-amber-500/50 ring-1 ring-amber-500/25 dark:border-amber-500/40"
                : "border-[#E5E7EB] dark:border-slate-800"
            }`}
          >
            {session.user.requires_passkey_enrollment && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Action Required — First-Time Passkey Binding:</strong> Register at least one
                  device passkey below to unlock full portal navigation. You can enroll multiple trusted
                  devices (laptop + phone) and revoke lost keys anytime.
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <Fingerprint className="h-3.5 w-3.5" />
                  Passwordless FIDO2 / WebAuthn · Multi-Device
                </div>
                <h2 className="mt-0.5 text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
                  Registered Passkeys ({passkeys.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Enroll multiple named devices (laptop, phone, hardware key) and revoke lost passkeys individually.
                  Removing your final passkey re-enables enrollment on next sign-in.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleRegisterPasskey}
              className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                maxLength={120}
                value={passkeyDeviceName}
                onChange={(e) => setPasskeyDeviceName(e.target.value)}
                placeholder="Device label (e.g., Work Laptop Touch ID, YubiKey)"
                className="h-10 flex-1 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={registeringPasskey || !passkeySupported}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
              >
                {registeringPasskey ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <KeyRound className="h-3.5 w-3.5" />
                )}
                Register Passkey
              </button>
            </form>

            {!passkeySupported && (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                This browser does not expose WebAuthn passkey APIs. Email OTP remains available.
              </p>
            )}

            <div className="mt-4 space-y-2">
              {passkeysLoading ? (
                <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                  Loading registered passkeys...
                </div>
              ) : passkeys.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E5E7EB] p-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  No passkeys enrolled yet. Click <strong>Register Passkey</strong> above to enable one-tap FIDO2 sign-in.
                </p>
              ) : (
                passkeys.map((pk) => (
                  <div
                    key={pk.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-obsidian-950"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {pk.device_name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Added {new Date(pk.created_at).toLocaleDateString()}
                        {pk.last_used_at
                          ? ` · Last used ${new Date(pk.last_used_at).toLocaleString()}`
                          : " · Never used"}
                        {pk.transports.length > 0 ? ` · ${pk.transports.join(", ")}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={deletingPasskeyId === pk.id}
                      onClick={() => void handleDeletePasskey(pk)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                    >
                      {deletingPasskeyId === pk.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Single-Use Cryptographic Recovery Codes Vault */}
            <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-50/50 p-4 dark:border-amber-500/25 dark:bg-amber-500/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    <KeyRound className="h-3.5 w-3.5" />
                    Single-Use Cryptographic Recovery Codes
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Required as Layer-2 verification if you ever lose your Passkey device and sign
                    in via Email OTP. Stored hashed; each code burns permanently on use.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {recoveryStatus && (
                    <span className="rounded-full border border-amber-500/35 bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:bg-obsidian-950 dark:text-amber-300">
                      {recoveryStatus.remaining_codes_count}/{recoveryStatus.total_codes_count || 8} left
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={regeneratingCodes || Boolean(session?.is_restricted_recovery)}
                    title={
                      session?.is_restricted_recovery
                        ? "Sign in with a Passkey to regenerate recovery codes"
                        : "Mint 8 fresh single-use recovery codes"
                    }
                    onClick={() => void handleRegenerateRecoveryCodes()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-600/40 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50 dark:bg-obsidian-950 dark:text-amber-300"
                  >
                    {regeneratingCodes ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {recoveryStatus && recoveryStatus.total_codes_count > 0
                      ? "Regenerate 8 Codes"
                      : "Generate 8 Codes"}
                  </button>
                </div>
              </div>

              {freshRecoveryCodes && freshRecoveryCodes.length > 0 && (
                <div className="mt-3 rounded-lg border border-emerald-500/35 bg-white p-3.5 dark:bg-obsidian-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                      Save Offline Now — Shown Only Once
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void navigator.clipboard.writeText(freshRecoveryCodes.join("\n"))
                      }
                      className="rounded border border-emerald-500/40 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                    >
                      Copy All 8 Codes
                    </button>
                  </div>
                  <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {freshRecoveryCodes.map((code) => (
                      <code
                        key={code}
                        className="rounded border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1.5 text-center font-mono text-xs font-semibold text-slate-900 dark:border-slate-800 dark:bg-obsidian-900 dark:text-emerald-300"
                      >
                        {code}
                      </code>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Private Admin Work-Time Tracker — strictly visible inside own Admin/Super-Admin profile */}
          {isPrivileged && (
            <div className="space-y-6">
              <section className="rounded-xl border border-emerald-500/30 bg-white p-4 sm:p-5 dark:border-emerald-500/25 dark:bg-obsidian-900">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      <Clock className="h-3.5 w-3.5" />
                      Private · Admin Work-Time Tracker
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal ${
                          workTimerState === "static_counting"
                            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : workTimerState === "away"
                              ? "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-300"
                              : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {workTimerState === "static_counting"
                          ? "Static · counting bounded"
                          : workTimerState === "away"
                            ? "Away · bounded flush"
                            : "Input active · timer reset"}
                      </span>
                    </div>
                    <h2 className="mt-0.5 text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
                      Your Active Hours Worked (Profile Only)
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Visible only in your own profile. Resets on active mouse/keyboard input; accounts bounded intervals when static, away, or closing tabs.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadWorkTime()}
                    disabled={workTimeLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${workTimeLoading ? "animate-spin" : ""}`}
                    />
                    Refresh Hours
                  </button>
                </div>

                {workTime && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        This Session
                      </span>
                      <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatHoursMinutes(workTime.current_session_seconds)}
                      </p>
                      <span className="font-mono text-[10px] text-slate-500">
                        Route: {workTime.current_route || "/settings"}
                      </span>
                    </div>

                    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Today (WAT)
                      </span>
                      <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {workTime.today_hours.toFixed(2)} hrs
                      </p>
                      <span className="font-mono text-[10px] text-slate-500">
                        {formatHoursMinutes(workTime.today_seconds)}
                      </span>
                    </div>

                    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Last 7 Days
                      </span>
                      <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {workTime.last_7_days_hours.toFixed(2)} hrs
                      </p>
                      <span className="font-mono text-[10px] text-slate-500">
                        {formatHoursMinutes(workTime.last_7_days_seconds)}
                      </span>
                    </div>

                    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Total Accumulated
                      </span>
                      <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {workTime.total_hours.toFixed(2)} hrs
                      </p>
                      <span className="font-mono text-[10px] text-slate-500">
                        Across {workTime.tracked_sessions_count} session(s)
                      </span>
                    </div>
                  </div>
                )}
              </section>

              <AdminAttendanceLogCard />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: User Settings (Theme, Web Audio Cues & Preview, Email Alerts) */}
      {activeTab === "preferences" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-6 dark:border-slate-800 dark:bg-obsidian-900">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {theme === "dark" ? (
                <Moon className="h-4 w-4 text-emerald-500" />
              ) : (
                <Sun className="h-4 w-4 text-amber-500" />
              )}
              Workspace Appearance &amp; Web Audio Cues
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Test or toggle subtle harmonic cues played on sign-in, sign-up, and soft marimba sign-out.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 font-semibold transition ${
                  theme === "dark"
                    ? "border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-[#E5E7EB] bg-[#FAFAFA] text-slate-700 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-300"
                }`}
              >
                <Moon className="h-4 w-4" />
                Dark Command-Center
              </button>
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 font-semibold transition ${
                  theme === "light"
                    ? "border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-[#E5E7EB] bg-[#FAFAFA] text-slate-700 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-300"
                }`}
              >
                <Sun className="h-4 w-4" />
                Light Enterprise
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Preview Web Audio Feedback Cues
              </span>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => playSignInCue({ force: true })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200"
                >
                  <Volume2 className="h-3.5 w-3.5 text-emerald-500" />
                  Sign-In Chime
                </button>
                <button
                  type="button"
                  onClick={() => playSignUpCue({ force: true })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200"
                >
                  <Volume2 className="h-3.5 w-3.5 text-sky-500" />
                  Sign-Up Chord
                </button>
                <button
                  type="button"
                  onClick={() => playSignOutCue({ force: true })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200"
                >
                  <Volume2 className="h-3.5 w-3.5 text-amber-500" />
                  Sign-Out Cadence
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-6 dark:border-slate-800 dark:bg-obsidian-900">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Bell className="h-4 w-4 text-emerald-500" />
              Audio &amp; Email Notification Preferences
            </h2>
            <form onSubmit={handleSavePreferences} className="mt-4 space-y-3 text-xs">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 dark:border-slate-800 dark:bg-obsidian-950">
                <div>
                  <span className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                    {soundEnabled ? (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    Play Sign-In / Sign-Up / Sign-Out Web Audio
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                    Enables soft non-beep harmonic cues during authentication events.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={(e) => setSoundEnabled(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 dark:border-slate-800 dark:bg-obsidian-950">
                <div>
                  <span className="block font-semibold text-slate-900 dark:text-slate-100">
                    Email Sign-In Alerts
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                    Email {session.user.email} whenever a new login session starts.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={emailLoginAlerts}
                  onChange={(e) => setEmailLoginAlerts(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 dark:border-slate-800 dark:bg-obsidian-950">
                <div>
                  <span className="block font-semibold text-slate-900 dark:text-slate-100">
                    Email Task &amp; CAPA Alerts
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                    Receive updates on assigned tasks, rejections, and closed findings.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={emailTaskAlerts}
                  onChange={(e) => setEmailTaskAlerts(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>

              {isPrivileged && (
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 dark:border-slate-800 dark:bg-obsidian-950">
                  <div>
                    <span className="block font-semibold text-slate-900 dark:text-slate-100">
                      Corner Admin Login / Logout Banner
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                      Show brief corner notification when admins sign in or out of work.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={adminPresenceBanners}
                    onChange={(e) => setAdminPresenceBanners(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={savingPrefs}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
              >
                {savingPrefs ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Preferences
              </button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 3: Personal Login Sessions Tracker */}
      {activeTab === "sessions" && (
        <section className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Laptop className="h-4 w-4 text-emerald-500" />
                Your Login Sessions ({sessions.length} Total)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Strict non-sliding limits ({session.lock_policy_minutes}m Turnstile check ·{" "}
                {session.ttl_policy_hours}h max cap).
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSessions()}
              disabled={sessionsLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${sessionsLoading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>

          {sessionsLoading ? (
            <div className="flex items-center gap-2 p-6 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              Loading your login sessions...
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950">
                <tr>
                  <th className="px-3 py-3 sm:px-5">Device &amp; Route</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-5">Created / Expires</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-5">Lock Window</th>
                  <th className="px-3 py-3 sm:px-5">Status</th>
                  <th className="px-3 py-3 sm:px-5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
                {sessions.map((item) => (
                  <tr key={item.session_id}>
                    <td className="px-3 py-3 sm:px-5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.device_summary}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          ({item.auth_provider})
                        </span>
                        {item.is_current && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            CURRENT
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Route: {item.current_route || "/dashboard"}
                        {item.client_ip ? ` · IP: ${item.client_ip}` : ""}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-500 md:hidden dark:text-slate-400">
                        Started {new Date(item.created_at).toLocaleString()} · Left{" "}
                        {formatShortRemaining(item.remaining_seconds)}
                      </p>
                    </td>
                    <td className="hidden px-3 py-3 font-mono md:table-cell sm:px-5">
                      <div className="text-slate-800 dark:text-slate-200">
                        {new Date(item.created_at).toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.is_revoked
                          ? "Ended"
                          : `Ends in ${formatShortRemaining(item.remaining_seconds)} (${item.ttl_policy_hours}h max)`}
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 font-mono md:table-cell sm:px-5">
                      {item.is_revoked
                        ? "—"
                        : item.is_locked
                          ? "Locked (Turnstile)"
                          : `${Math.floor(item.lock_remaining_seconds / 60)}m / ${item.lock_policy_minutes}m`}
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                          item.is_revoked
                            ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                            : item.is_locked
                              ? "border-amber-500/30 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
                              : "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                        }`}
                      >
                        {item.is_revoked
                          ? "Revoked / Expired"
                          : item.is_locked
                            ? "Locked"
                            : "Active"}
                      </span>
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      {!item.is_revoked && (
                        <button
                          type="button"
                          disabled={revokingId === item.session_id}
                          onClick={() => void handleRevokeSession(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:bg-rose-500/10 dark:text-rose-300"
                        >
                          {revokingId === item.session_id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <PowerOff className="h-3 w-3" />
                          )}
                          {item.is_current ? "Sign Out" : "Revoke"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {/* Self-Service GRC Role Upgrade Request (hidden for Super-Admin) */}
      <RoleUpgradeRequestCard session={session} />

      {/* NDPA 2023 & GDPR: Signed Agreement Receipt, DSAR Export & Account Erasure */}
      <PrivacyDataRightsPanel session={session} />
    </div>
  );
}
