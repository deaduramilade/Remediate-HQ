"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileSignature,
  Loader2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  deleteMyAccount,
  deletePersonalData,
  downloadDsarDataExport,
  downloadPrivacyConsentReceiptPdf,
  fetchUserPrivacyOverview,
  GrcApiError,
  requestDsarDataExport,
} from "@/lib/grc-client";
import type { SessionInfoResponse, UserPrivacyOverviewResponse } from "@/types/grc";

interface PrivacyDataRightsPanelProps {
  session: SessionInfoResponse;
}

function triggerBlobDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function triggerJsonDownload(filename: string, payload: unknown) {
  triggerBlobDownload(
    filename,
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
  );
}

export function PrivacyDataRightsPanel({ session }: PrivacyDataRightsPanelProps) {
  const [overview, setOverview] = useState<UserPrivacyOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [personalErasePhrase, setPersonalErasePhrase] = useState("");
  const [accountErasePhrase, setAccountErasePhrase] = useState("");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchUserPrivacyOverview();
      setOverview(res);
      setError(null);
    } catch (err) {
      setError(
        err instanceof GrcApiError
          ? err.message
          : "Unable to load privacy & data rights overview."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleRequestExport() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await requestDsarDataExport({
        verification_method:
          session.auth_provider === "PASSKEY" ? "PASSKEY_SESSION" : "PASSKEY_SESSION",
      });
      setNotice(
        "Verified Data Export (DSAR) request submitted! All Super-Admins and designated Data Protection Officers (DPOs) have been notified immediately."
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to submit DSAR request.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadExport(requestId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { blob, filename } = await downloadDsarDataExport(requestId);
      triggerBlobDownload(filename, blob);
      setNotice(
        `Downloaded ${filename}. Daily collection reminders have been stopped automatically.`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to download data package.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadPdfReceipt() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { blob, filename } = await downloadPrivacyConsentReceiptPdf();
      triggerBlobDownload(filename, blob);
      setNotice(`Downloaded formatted PDF privacy receipt (${filename}).`);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to download PDF receipt.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePersonalData(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await deletePersonalData({
        confirmation_phrase: personalErasePhrase,
      });
      setPersonalErasePhrase("");
      setNotice(res.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to erase personal data.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteMyAccount({
        confirmation_phrase: accountErasePhrase,
      });
      if (typeof window !== "undefined") {
        window.location.assign("/login");
      }
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to delete account.");
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white/95 p-5 shadow-sm backdrop-blur-md dark:border-white/[0.12] dark:bg-[#0D1017]/85">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3.5 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            NDPA 2023 &amp; GDPR · Privacy &amp; Data Rights
          </div>
          <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-50">
            Privacy Agreement, Data Export (DSAR) &amp; Account Erasure
          </h2>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          Loading your privacy &amp; data rights...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Card 1: Signed Agreement Receipt + DSAR Export */}
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 text-xs dark:border-slate-800 dark:bg-obsidian-950/80">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                  <FileSignature className="h-4 w-4 text-emerald-500" />
                  Signed Data Use &amp; Privacy Agreement ({overview?.current_agreement_version ?? "v1.0"})
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {overview?.latest_consent ? "SIGNED" : "ACTIVE"}
                </span>
              </div>
              {overview?.latest_consent ? (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Signed by <strong>{overview.latest_consent.signed_name}</strong> on{" "}
                    <span className="font-mono">
                      {new Date(overview.latest_consent.signed_at).toLocaleString()}
                    </span>
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDownloadPdfReceipt()}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                    >
                      <Download className="h-3 w-3" />
                      PDF Receipt
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerJsonDownload(
                          `remediatehq-privacy-consent-${overview.latest_consent?.agreement_version}.json`,
                          overview.latest_consent
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200"
                    >
                      <Download className="h-3 w-3" />
                      JSON
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  Your account is covered under RemediateHQ NDPA 2023 &amp; GDPR data governance.
                </p>
              )}
            </div>

            {/* DSAR Request & 7-Day Authenticated Download */}
            <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 text-xs dark:border-slate-800 dark:bg-obsidian-950/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                    Request My Data Export (DSAR)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Super-Admin &amp; DPO are alerted immediately. Once released, you have{" "}
                    <strong>7 days</strong> to collect your package (with daily reminders until downloaded).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRequestExport()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Request My Data
                </button>
              </div>

              {(overview?.dsar_requests ?? []).filter((r) => r.request_type === "DATA_EXPORT").length >
                0 && (
                <div className="space-y-2 border-t border-[#E5E7EB] pt-3 dark:border-slate-800">
                  {(overview?.dsar_requests ?? [])
                    .filter((r) => r.request_type === "DATA_EXPORT")
                    .map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white p-3 dark:border-slate-800 dark:bg-obsidian-900"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                              {req.status.replace(/_/g, " ")}
                            </span>
                            {req.days_remaining !== null &&
                              req.days_remaining !== undefined &&
                              req.status === "APPROVED_RELEASED" && (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-700 dark:text-amber-300">
                                  <Clock className="h-3 w-3" />
                                  {req.days_remaining}d left · {req.reminder_count} reminder(s)
                                </span>
                              )}
                          </div>
                          <p className="font-mono text-[10px] text-slate-500">
                            Requested {new Date(req.requested_at).toLocaleString()}
                            {req.approved_by_name ? ` · Approved by ${req.approved_by_name}` : ""}
                          </p>
                          {req.rejection_reason && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400">
                              Reason: {req.rejection_reason}
                            </p>
                          )}
                        </div>
                        {(req.status === "APPROVED_RELEASED" || req.status === "DOWNLOADED") && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDownloadExport(req.id)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-[11px] font-semibold text-obsidian-950 hover:bg-emerald-400 disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download Released Data (.zip)
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Verified Personal Data Deletion & Permanent Account Deletion */}
          <div className="space-y-4 rounded-xl border border-rose-500/30 bg-rose-500/[0.04] p-4 text-xs dark:border-rose-500/30 dark:bg-rose-950/20">
            <div>
              <h3 className="flex items-center gap-1.5 font-semibold text-rose-800 dark:text-rose-300">
                <Trash2 className="h-4 w-4" />
                Delete My Data &amp; Delete My Account
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                Verified erasure under NDPA 2023 &amp; GDPR. Permanent account deletion erases
                all PII, sessions, passkeys, recovery codes, and personal messages while
                pseudonymizing historical GRC audit logs as &ldquo;Deleted User&rdquo; to
                preserve regulatory integrity.
              </p>
            </div>

            <form onSubmit={handleDeletePersonalData} className="space-y-2 border-t border-rose-500/20 pt-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Erase Personal Data (keeps account active) — type{" "}
                  <code className="font-mono text-rose-700 dark:text-rose-300">
                    DELETE PERSONAL DATA
                  </code>
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={personalErasePhrase}
                    onChange={(e) => setPersonalErasePhrase(e.target.value)}
                    placeholder="DELETE PERSONAL DATA"
                    className="h-9 flex-1 rounded-lg border border-rose-500/30 bg-white px-3 font-mono text-xs text-slate-900 focus:border-rose-500 focus:outline-none dark:bg-obsidian-950 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={busy || personalErasePhrase.trim().toUpperCase() !== "DELETE PERSONAL DATA"}
                    className="h-9 rounded-lg border border-rose-500/40 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-45 dark:bg-obsidian-950 dark:text-rose-300 dark:hover:bg-rose-500/15"
                  >
                    Erase Data
                  </button>
                </div>
              </label>
            </form>

            <form onSubmit={handleDeleteAccount} className="space-y-2 border-t border-rose-500/20 pt-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Delete Account Permanently — type{" "}
                  <code className="font-mono text-rose-700 dark:text-rose-300">
                    DELETE MY ACCOUNT
                  </code>
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={accountErasePhrase}
                    onChange={(e) => setAccountErasePhrase(e.target.value)}
                    placeholder="DELETE MY ACCOUNT"
                    className="h-9 flex-1 rounded-lg border border-rose-500/30 bg-white px-3 font-mono text-xs text-slate-900 focus:border-rose-500 focus:outline-none dark:bg-obsidian-950 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={busy || accountErasePhrase.trim().toUpperCase() !== "DELETE MY ACCOUNT"}
                    className="h-9 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-45"
                  >
                    Delete Account
                  </button>
                </div>
              </label>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
