"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, HardDrive, Loader2, RefreshCw, XCircle } from "lucide-react";
import { fetchStorageHealth, type StorageHealthSnapshot } from "@/lib/grc-client";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StorageHealthCard() {
  const [health, setHealth] = useState<StorageHealthSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchStorageHealth();
      setHealth(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load storage health.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-obsidian-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-100">
            Railway Persistent Volume Storage
          </h3>
          {health && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                health.volume_writable
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              }`}
            >
              {health.volume_writable ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <XCircle className="h-3 w-3" />
              )}
              {health.volume_writable ? "Mounted & Writable" : "Write Error"}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void loadHealth()}
          disabled={loading}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#E5E7EB] px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-obsidian-850"
        >
          {loading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          Refresh
        </button>
      </div>

      {error && (
        <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>
      )}

      {health && (
        <div className="mt-3 space-y-2.5 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 dark:border-slate-800 dark:bg-obsidian-950">
              <div className="text-[10px] font-mono uppercase text-slate-500">Resolved Path</div>
              <div className="mt-0.5 truncate font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                {health.resolved_storage_dir}
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 dark:border-slate-800 dark:bg-obsidian-950">
              <div className="text-[10px] font-mono uppercase text-slate-500">Railway Mount</div>
              <div className="mt-0.5 truncate font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                {health.railway_volume_mount_path || "Using PRIVATE_STORAGE_DIR"}
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 dark:border-slate-800 dark:bg-obsidian-950">
              <div className="text-[10px] font-mono uppercase text-slate-500">Stored Evidence</div>
              <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                {health.stored_file_count} file{health.stored_file_count === 1 ? "" : "s"} ·{" "}
                {formatBytes(health.stored_bytes_total)}
              </div>
            </div>
          </div>

          {health.recent_files.length > 0 ? (
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-2.5 dark:border-slate-800 dark:bg-obsidian-950">
              <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-slate-500">
                Latest Files Stored on Volume
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto font-mono text-[11px]">
                {health.recent_files.map((f) => (
                  <div
                    key={f.storage_key}
                    className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                  >
                    <span className="truncate">{f.storage_key}</span>
                    <span className="shrink-0 text-slate-500">{formatBytes(f.size_bytes)}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              No uploaded files on this volume yet — upload a document on /cases and click Refresh
              to confirm it appears immediately.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
