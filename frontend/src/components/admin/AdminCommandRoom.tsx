"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  Loader2,
  MessageSquare,
  Pin,
  PinOff,
  RefreshCw,
  Send,
} from "lucide-react";
import {
  fetchAdminRoomOverview,
  GrcApiError,
  postAdminRoomMessage,
  toggleAdminRoomPin,
} from "@/lib/grc-client";
import type { AdminRoomMessageType, AdminRoomOverviewResponse } from "@/types/grc";

const MSG_TYPE_LABELS: Record<AdminRoomMessageType, string> = {
  CHAT: "Chat",
  TASK_NOTE: "Task Note",
  HANDOFF: "Handoff",
};

export function AdminCommandRoom() {
  const [data, setData] = useState<AdminRoomOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [content, setContent] = useState("");
  const [messageType, setMessageType] = useState<AdminRoomMessageType>("CHAT");
  const [relatedCaseId, setRelatedCaseId] = useState("");
  const [pinOnSend, setPinOnSend] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRoom = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchAdminRoomOverview();
      setData(res);
      setError(null);
    } catch (err) {
      if (!silent) {
        setError(
          err instanceof GrcApiError
            ? err.message
            : "Unable to load Admin Command Room."
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoom(false);
    const intervalId = window.setInterval(() => void loadRoom(true), 20_000);
    return () => window.clearInterval(intervalId);
  }, [loadRoom]);

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim() || posting) return;
    setPosting(true);
    setError(null);
    try {
      await postAdminRoomMessage({
        content: content.trim(),
        message_type: messageType,
        related_case_id: relatedCaseId.trim() || undefined,
        is_pinned: pinOnSend,
      });
      setContent("");
      setRelatedCaseId("");
      setPinOnSend(false);
      await loadRoom(true);
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Failed to post message."
      );
    } finally {
      setPosting(false);
    }
  }

  async function handleTogglePin(messageId: string) {
    try {
      await toggleAdminRoomPin(messageId);
      await loadRoom(true);
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Failed to update pin state."
      );
    }
  }

  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-5 dark:border-slate-800 dark:bg-obsidian-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3.5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <MessageSquare className="h-3.5 w-3.5" />
            Admin Command Room · Live Chat, Pinned Notes &amp; Auto Work Tracker
          </div>
          <h2 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Internal Admin Collaboration &amp; Automated Progress Board
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void loadRoom(false)}
          disabled={loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Sync
        </button>
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Pinned Notes + Live Admin Chat */}
        <div className="space-y-4 xl:col-span-7">
          {/* Pinned Notes Board */}
          {data && data.pinned_notes.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                <Pin className="h-3 w-3" />
                Pinned Operational Notes ({data.pinned_notes.length})
              </div>
              <div className="space-y-2">
                {data.pinned_notes.map((note) => (
                  <div
                    key={note.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/20 bg-white/85 px-3 py-2 text-xs dark:bg-obsidian-950/85"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {note.author_name}
                        </span>
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-800 dark:text-amber-300">
                          {MSG_TYPE_LABELS[note.message_type]}
                        </span>
                        {note.related_case_id && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                            {note.related_case_id}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                        {note.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(note.id)}
                      title="Unpin note"
                      className="shrink-0 rounded p-1 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                    >
                      <PinOff className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Chat Timeline */}
          <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950/80">
            {loading && !data ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
                Loading Admin Command Room...
              </div>
            ) : !data || data.messages.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No admin chat messages yet. Post a quick update, task handoff, or pinned note below.
              </p>
            ) : (
              data.messages.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-obsidian-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {m.author_name}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {m.author_role}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] font-medium text-slate-600 dark:bg-obsidian-850 dark:text-slate-300">
                        {MSG_TYPE_LABELS[m.message_type]}
                      </span>
                      {m.related_case_id && (
                        <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {m.related_case_id}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-400">
                        {new Date(m.created_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleTogglePin(m.id)}
                        title={m.is_pinned ? "Unpin" : "Pin note"}
                        className={`rounded p-1 transition ${
                          m.is_pinned
                            ? "text-amber-600 hover:bg-amber-500/15 dark:text-amber-300"
                            : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-obsidian-850"
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                    {m.content}
                  </p>
                </div>
              ))
            )}
          </div>

          {/* Chat Composer */}
          <form onSubmit={handlePost} className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={messageType}
                onChange={(e) => setMessageType(e.target.value as AdminRoomMessageType)}
                className="h-8 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
              >
                <option value="CHAT">Chat Update</option>
                <option value="TASK_NOTE">Task Note</option>
                <option value="HANDOFF">Shift Handoff</option>
              </select>
              <input
                type="text"
                value={relatedCaseId}
                onChange={(e) => setRelatedCaseId(e.target.value)}
                placeholder="Case / Finding ID (optional, e.g. EV-019)"
                className="h-8 w-56 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 font-mono text-xs text-slate-800 placeholder:text-slate-400 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={pinOnSend}
                  onChange={(e) => setPinOnSend(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                Pin to top
              </label>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write a message, operational note, or task handoff for Admins..."
                required
                minLength={2}
                maxLength={2000}
                className="h-10 flex-1 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={posting || !content.trim()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
              >
                {posting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Post
              </button>
            </div>
          </form>
        </div>

        {/* Right: Automated Per-Person Work Progress Tracker */}
        <div className="space-y-3 xl:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
              Automated Per-Person Work Tracker (Live)
            </div>
            <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
              Auto-synced
            </span>
          </div>

          <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
            {(data?.work_progress_tracker ?? []).map((member) => {
              const dotClass =
                member.presence_status === "online"
                  ? "bg-emerald-500"
                  : member.presence_status === "away"
                    ? "bg-amber-400"
                    : "bg-slate-400";
              return (
                <div
                  key={member.user_id}
                  className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-xs dark:border-slate-800 dark:bg-obsidian-950/80"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`}
                        title={`Presence: ${member.presence_status}`}
                      />
                      <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {member.full_name}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {member.completion_pct}%
                    </span>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    {member.role} · {member.domain_specialty || "General"}
                  </p>

                  {/* Live Completion Progress Bar */}
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        member.overdue_count > 0 ? "bg-amber-500" : "bg-emerald-500"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, member.completion_pct))}%` }}
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                    <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {member.completed_count}/{member.total_assigned} Done
                    </span>
                    <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-blue-700 dark:text-blue-300">
                      {member.in_progress_count} Active
                    </span>
                    {member.open_findings_count > 0 && (
                      <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-800 dark:text-amber-300">
                        {member.open_findings_count} CAPA
                      </span>
                    )}
                    {member.overdue_count > 0 && (
                      <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-semibold text-rose-700 dark:text-rose-300">
                        {member.overdue_count} Overdue
                      </span>
                    )}
                  </div>

                  {member.latest_task_title && (
                    <p className="mt-1.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      Focus: <span className="text-slate-700 dark:text-slate-300">{member.latest_task_title}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
