import React from "react";

interface RhqLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Geometric RHQ Monogram Mark + RemediateHQ Wordmark.
 * Renders a chamfered octagonal compliance frame housing interlocking R, H, Q geometry.
 */
export function RhqLogo({ compact = false, className = "" }: RhqLogoProps) {
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-700/80 dark:bg-obsidian-850">
        <svg
          width="28"
          height="28"
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="RHQ Geometric Monogram"
          className="text-slate-900 dark:text-slate-50"
        >
          {/* Chamfered Compliance Perimeter */}
          <path
            d="M11 3H29L37 11V29L29 37H11L3 29V11L11 3Z"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="1.5"
          />
          {/* Geometric R (left vertical + loop + leg) */}
          <path
            d="M9.5 27V13H15.2C17.2 13 18.5 14.1 18.5 16C18.5 17.8 17.2 19 15.2 19H9.5M14.2 19L18.5 27"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
          {/* Geometric H crossbar bridging R-stem & Q-loop */}
          <path
            d="M18.5 20H24.5M24.5 13V27"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="square"
          />
          {/* Geometric Q ring + assurance tail */}
          <circle
            cx="28.5"
            cy="20"
            r="5.5"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M29.8 22.8L33.5 26.8"
            stroke="#10B981"
            strokeWidth="2.4"
            strokeLinecap="square"
          />
          {/* Closed-Loop Assurance Node */}
          <rect x="31.5" y="6.5" width="3.5" height="3.5" rx="0.75" fill="#10B981" />
        </svg>
      </div>

      {!compact && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              RemediateHQ
            </span>
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-emerald-700 dark:text-emerald-400">
              RHQ
            </span>
          </div>
          <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
            PayBridge NG · GRC208
          </span>
        </div>
      )}
    </div>
  );
}
