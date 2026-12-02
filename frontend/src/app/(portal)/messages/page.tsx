"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Inbox,
  Loader2,
  Mail,
  RefreshCw,
  Reply,
  Send,
  ShieldCheck,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import {
  fetchMessagesOverview,
  GrcApiError,
  markInternalMessageRead,
  sendInternalMessage,
} from "@/lib/grc-client";
import type { InternalMessageRead, MessagesOverviewResponse } from "@/types/grc";

type BoxTab = "inbox" | "sent";

export default function MessagesPage() {
  const { session } = usePortalSession();
  const [data, setData] = useState<MessagesOverviewResponse | null>(null);
  const [activeTab, setActiveTab] = useState<BoxTab>("inbox");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);

  const [recipientId, setRecipientId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMessagesOverview();
      setData(res);
      if (!recipientId && res.allowed_recipients.length > 0) {
        setRecipientId(res.allowed_recipients[0].id);
      }
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to load messages.");
    } finally {
      setLoading(false);
    }
  }, [session, recipientId]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const list = activeTab === "inbox" ? (data?.inbox ?? []) : (data?.sent ?? []);
  const selectedMsg: InternalMessageRead | null =
    list.find((m) => m.id === selectedId) ?? list[0] ?? null;

  async function handleSelectMessage(msg: InternalMessageRead) {
    setSelectedId(msg.id);
    if (activeTab === "inbox" && !msg.is_read) {
      try {
        await markInternalMessageRead(msg.id);
        setData((prev) =>
          prev
            ? {
                ...prev,
                unread_count: Math.max(0, prev.unread_count - 1),
                inbox: prev.inbox.map((item) =>
                  item.id === msg.id ? { ...item, is_read: true } : item
                ),
              }
            : prev
        );
      } catch {
        // Ignore silent read update failure
      }
    }
  }

  function handleReply(msg: InternalMessageRead) {
    const replyTargetId =
      activeTab === "inbox" ? msg.sender_id : msg.recipient_id;
    setRecipientId(replyTargetId);
    setSubject(msg.subject.startsWith("Re:") ? msg.subject : `Re: ${msg.subject}`);
    setBody("");
    setComposeOpen(true);
    setFeedback(null);
    setError(null);
  }

  async function handleSend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!recipientId || !subject.trim() || !body.trim() || sending) return;
    setSending(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await sendInternalMessage({
        recipient_id: recipientId,
        subject: subject.trim(),
        body: body.trim(),
      });
      setSubject("");
      setBody("");
      setComposeOpen(false);
      setActiveTab("sent");
      setSelectedId(created.id);
      setFeedback(
        `Message delivered to ${created.recipient_name} and email alert dispatched.`
      );
      await loadMessages();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white/95 p-4 backdrop-blur-md sm:flex-row sm:items-center sm:p-6 dark:border-white/[0.12] dark:bg-[#0D1017]/80">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Mail className="h-3.5 w-3.5" />
            Secure Internal Mail &amp; Messaging · Anti-Spam Protected
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Messages &amp; Inbox
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {session?.user.role === "USER"
              ? "Send direct messages to Admins & Super-Admins for support or role onboarding. Rate-limited to prevent spam."
              : "Authenticated internal messaging across your RemediateHQ team with instant email alerts and anti-spam guards."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadMessages()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setComposeOpen((v) => !v);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            <Send className="h-3.5 w-3.5" />
            {composeOpen ? "Close Composer" : "New Message"}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Compose Panel */}
      {composeOpen && (
        <form
          onSubmit={handleSend}
          className="space-y-4 rounded-xl border border-emerald-500/35 bg-white/95 p-5 shadow-lg backdrop-blur-md dark:border-emerald-500/25 dark:bg-[#0D1017]/90"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Compose Internal Message
            </h2>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              Max 10 / 15m · Duplicate-burst protected
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Recipient</span>
              <select
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                required
                className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
              >
                {(data?.allowed_recipients ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.role}) — {u.email}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Subject</span>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                minLength={3}
                maxLength={160}
                placeholder="e.g., Role Assignment Request or Control Inquiry"
                className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Message</span>
            <textarea
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              minLength={2}
              maxLength={4000}
              placeholder="Write your message here..."
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setComposeOpen(false)}
              className="rounded-lg border border-[#E5E7EB] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || !recipientId || !subject.trim() || !body.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Send Message
            </button>
          </div>
        </form>
      )}

      {/* Two-Pane Inbox / Reader */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left List */}
        <section className="rounded-xl border border-[#E5E7EB] bg-white/95 backdrop-blur-md lg:col-span-5 dark:border-white/[0.12] dark:bg-[#0D1017]/80">
          <div className="flex items-center gap-1 border-b border-[#E5E7EB] p-2 dark:border-white/[0.10]">
            <button
              type="button"
              onClick={() => {
                setActiveTab("inbox");
                setSelectedId(null);
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                activeTab === "inbox"
                  ? "bg-slate-900 text-white dark:bg-emerald-500/20 dark:text-emerald-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]"
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              Inbox {data && data.unread_count > 0 ? `(${data.unread_count})` : ""}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("sent");
                setSelectedId(null);
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                activeTab === "sent"
                  ? "bg-slate-900 text-white dark:bg-emerald-500/20 dark:text-emerald-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]"
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              Sent ({data?.sent.length ?? 0})
            </button>
          </div>

          <div className="divide-y divide-[#E5E7EB] dark:divide-white/[0.08]">
            {loading ? (
              <div className="flex items-center justify-center gap-2 p-8 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                Loading messages...
              </div>
            ) : list.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {activeTab === "inbox"
                  ? "Your inbox is empty."
                  : "You haven't sent any messages yet."}
              </p>
            ) : (
              list.map((m) => {
                const isSelected = selectedMsg?.id === m.id;
                const counterparty =
                  activeTab === "inbox" ? m.sender_name : m.recipient_name;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void handleSelectMessage(m)}
                    className={`w-full px-4 py-3 text-left transition ${
                      isSelected
                        ? "bg-emerald-50/70 dark:bg-emerald-500/10"
                        : "hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {activeTab === "inbox" && !m.is_read && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                        )}
                        {counterparty}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {new Date(m.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                      {m.subject}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {m.body}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Reader */}
        <section className="rounded-xl border border-[#E5E7EB] bg-white/95 p-5 backdrop-blur-md lg:col-span-7 dark:border-white/[0.12] dark:bg-[#0D1017]/80">
          {selectedMsg ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E7EB] pb-4 dark:border-white/[0.10]">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {selectedMsg.subject}
                  </h2>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    From: {selectedMsg.sender_name} ({selectedMsg.sender_email} ·{" "}
                    {selectedMsg.sender_role})
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    To: {selectedMsg.recipient_name} ({selectedMsg.recipient_email} ·{" "}
                    {selectedMsg.recipient_role}) ·{" "}
                    {new Date(selectedMsg.created_at).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleReply(selectedMsg)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                >
                  <Reply className="h-3.5 w-3.5" />
                  Reply
                </button>
              </div>

              <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                {selectedMsg.body}
              </div>
            </div>
          ) : (
            <div className="flex min-h-[240px] flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
              <Mail className="mb-2 h-6 w-6 opacity-40" />
              Select a message to read or click <strong>New Message</strong> to start a
              conversation.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
