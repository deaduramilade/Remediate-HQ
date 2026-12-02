"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  fetchContactAliases,
  GrcApiError,
  linkContactAlias,
  unlinkContactAlias,
} from "@/lib/grc-client";
import type { ContactAliasOverviewResponse, UserSummary } from "@/types/grc";

interface ContactAliasesCardProps {
  users: UserSummary[];
}

export function ContactAliasesCard({ users }: ContactAliasesCardProps) {
  const [overview, setOverview] = useState<ContactAliasOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [primaryUserId, setPrimaryUserId] = useState("");
  const [aliasEmail, setAliasEmail] = useState("");
  const [aliasLabel, setAliasLabel] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const realUsers = users.filter(
    (u) => !u.email.toLowerCase().endsWith("@paybridge.ng")
  );
  const selectableUsers = realUsers.length > 0 ? realUsers : users;

  const loadAliases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchContactAliases();
      setOverview(data);
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Unable to load contact aliases."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAliases();
  }, [loadAliases]);

  useEffect(() => {
    if (!primaryUserId && selectableUsers.length > 0) {
      setPrimaryUserId(selectableUsers[0].id);
    }
  }, [primaryUserId, selectableUsers]);

  async function handleLink(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryUserId || !aliasEmail.trim() || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await linkContactAlias({
        primary_user_id: primaryUserId,
        alias_email: aliasEmail.trim().toLowerCase(),
        alias_label: aliasLabel.trim() || undefined,
      });
      setAliasEmail("");
      setAliasLabel("");
      setNotice(
        `Linked ${created.alias_email} → ${created.primary_user_name} (${created.primary_user_email}). Messages to that alias now drop into their unified inbox and alert their main email.`
      );
      await loadAliases();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to link contact alias.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAcceptSuggestion(targetUserId: string, suggestedAlias: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await linkContactAlias({
        primary_user_id: targetUserId,
        alias_email: suggestedAlias,
        alias_label: "PayBridge NG Persona (Name Match)",
      });
      setNotice(
        `Confirmed link: ${created.alias_email} → ${created.primary_user_email}.`
      );
      await loadAliases();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to confirm alias link.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlink(aliasId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await unlinkContactAlias(aliasId);
      setNotice(`Unlinked alias ${res.alias_email}.`);
      await loadAliases();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to unlink alias.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-5 dark:border-slate-800 dark:bg-obsidian-900">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5E7EB] pb-3.5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Link2 className="h-3.5 w-3.5" />
            Unified Contact Aliasing &amp; Email Relay
          </div>
          <h2 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tie Fictitious PayBridge Emails to Real Accounts
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Messages sent to a linked <span className="font-mono">@paybridge.ng</span> address
            drop directly into the holder&apos;s unified inbox and email-notify their real
            Outlook/Gmail address. Exact name matches also auto-relay safely.
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {/* Auto-detected Name-Matched Suggestions */}
      {overview && overview.suggested_matches.length > 0 && (
        <div className="mt-4 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            Auto-Detected Name Matches ({overview.suggested_matches.length})
          </div>
          {overview.suggested_matches.map((s) => (
            <div
              key={s.alias_email}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-white/80 px-3 py-2 text-xs dark:bg-obsidian-950/80"
            >
              <div>
                <span className="font-mono text-slate-700 dark:text-slate-200">
                  {s.alias_email}
                </span>{" "}
                <span className="text-slate-400">→</span>{" "}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {s.primary_user_name}
                </span>{" "}
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  ({s.primary_user_email})
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAcceptSuggestion(s.primary_user_id, s.alias_email)}
                className="rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
              >
                Confirm Permanent Link
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Link New Alias Form */}
      <form onSubmit={handleLink} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
        <label className="space-y-1 text-xs md:col-span-4">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Primary Account Holder (Real Email)
          </span>
          <select
            value={primaryUserId}
            onChange={(e) => setPrimaryUserId(e.target.value)}
            required
            className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          >
            {selectableUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} — {u.email}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs md:col-span-4">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Fictitious / Alias Email to Relay
          </span>
          <input
            type="email"
            required
            value={aliasEmail}
            onChange={(e) => setAliasEmail(e.target.value)}
            placeholder="e.g. adaeze.okafor@paybridge.ng"
            className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          />
        </label>

        <label className="space-y-1 text-xs md:col-span-2">
          <span className="font-medium text-slate-700 dark:text-slate-300">Label</span>
          <input
            type="text"
            value={aliasLabel}
            onChange={(e) => setAliasLabel(e.target.value)}
            placeholder="PayBridge Persona"
            className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          />
        </label>

        <div className="flex items-end md:col-span-2">
          <button
            type="submit"
            disabled={busy || !primaryUserId || !aliasEmail.trim()}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
            Link Alias
          </button>
        </div>
      </form>

      {/* Active Linked Aliases Table */}
      <div className="mt-4">
        {loading ? (
          <p className="flex items-center gap-2 py-4 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
            Loading linked aliases...
          </p>
        ) : !overview || overview.aliases.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#E5E7EB] p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No explicit aliases linked yet. Link any <span className="font-mono">@paybridge.ng</span>{" "}
            contact above to route its mail to a real team member&apos;s inbox.
          </p>
        ) : (
          <div className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB] dark:divide-slate-800 dark:border-slate-800">
            {overview.aliases.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {a.alias_email}
                  </span>{" "}
                  <span className="text-slate-400">→</span>{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {a.primary_user_name}
                  </span>{" "}
                  <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                    ({a.primary_user_email})
                  </span>
                  {a.alias_label && (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-obsidian-850 dark:text-slate-400">
                      {a.alias_label}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUnlink(a.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3 w-3" />
                  Unlink
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
