import React from "react";

interface RhqLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * 3D Project Emblem Mark + RemediateHQ Wordmark.
 * Renders the GRC208 NIST CSF 2.0 3D medallion crest alongside the RHQ header identity.
 */
export function RhqLogo({ compact = false, className = "" }: RhqLogoProps) {
  return (
    <div className={`inline-flex min-w-0 items-center gap-2.5 select-none sm:gap-3 ${className}`}>
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-[#070B14] shadow-sm sm:h-10 sm:w-10 dark:border-slate-700/80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/rhq-project-emblem-3d.jpg"
          alt="RemediateHQ Emblem"
          className="h-full w-full object-cover"
        />
      </div>

      {!compact && (
        <div className="flex min-w-0 flex-col leading-none">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="truncate text-sm font-semibold tracking-tight text-slate-900 sm:text-[15px] dark:text-slate-50">
              RemediateHQ
            </span>
            <span className="hidden min-[360px]:inline-flex rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-emerald-700 dark:text-emerald-400">
              RHQ
            </span>
          </div>
          <span className="mt-1 truncate font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500 sm:tracking-[0.14em] dark:text-slate-400">
            PayBridge NG · GRC208
          </span>
        </div>
      )}
    </div>
  );
}

