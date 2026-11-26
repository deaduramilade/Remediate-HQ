"use client";

import React, { useEffect, useRef, useState } from "react";
import { CloudRain, Moon, Sun } from "lucide-react";
import type { ThemeMode } from "@/components/theme/ThemeProvider";

export type ThemeEffect = "rain" | "snow" | "stars" | "none";

export interface ThemeSwitchProps {
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  defaultEffect?: ThemeEffect;
  className?: string;
}

interface DropSpec {
  left: string;
  delay: string;
  duration: string;
  height: number;
  opacity: number;
}

const RAIN_DROPS: readonly DropSpec[] = [
  { left: "12%", delay: "0ms", duration: "950ms", height: 8, opacity: 0.55 },
  { left: "26%", delay: "260ms", duration: "1100ms", height: 10, opacity: 0.7 },
  { left: "41%", delay: "120ms", duration: "880ms", height: 7, opacity: 0.5 },
  { left: "58%", delay: "420ms", duration: "1050ms", height: 9, opacity: 0.65 },
  { left: "74%", delay: "190ms", duration: "920ms", height: 8, opacity: 0.6 },
  { left: "88%", delay: "340ms", duration: "1150ms", height: 10, opacity: 0.5 },
];

const BURST_DROPS: readonly DropSpec[] = [
  { left: "8%", delay: "0ms", duration: "550ms", height: 14, opacity: 0.8 },
  { left: "20%", delay: "70ms", duration: "600ms", height: 12, opacity: 0.7 },
  { left: "35%", delay: "40ms", duration: "520ms", height: 16, opacity: 0.85 },
  { left: "50%", delay: "110ms", duration: "580ms", height: 13, opacity: 0.75 },
  { left: "65%", delay: "25ms", duration: "540ms", height: 15, opacity: 0.8 },
  { left: "80%", delay: "90ms", duration: "610ms", height: 12, opacity: 0.7 },
  { left: "92%", delay: "55ms", duration: "560ms", height: 14, opacity: 0.75 },
];

const STAR_POINTS = [
  { left: "18%", top: "24%", delay: "0ms" },
  { left: "46%", top: "62%", delay: "300ms" },
  { left: "68%", top: "28%", delay: "150ms" },
  { left: "84%", top: "58%", delay: "450ms" },
] as const;

export function ThemeSwitch({
  theme,
  onThemeChange,
  defaultEffect = "rain",
  className = "",
}: ThemeSwitchProps) {
  const isDark = theme === "dark";
  const [bursting, setBursting] = useState(false);
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (burstTimerRef.current) {
        clearTimeout(burstTimerRef.current);
      }
    };
  }, []);

  const handleToggle = () => {
    const nextTheme: ThemeMode = isDark ? "light" : "dark";
    if (defaultEffect !== "none") {
      setBursting(true);
      if (burstTimerRef.current) {
        clearTimeout(burstTimerRef.current);
      }
      burstTimerRef.current = setTimeout(() => {
        setBursting(false);
      }, 650);
    }
    onThemeChange(nextTheme);
  };

  const nextModeLabel = isDark
    ? "Switch to Light Enterprise mode"
    : "Switch to Dark Command-Center mode";

  return (
    <>
      <style>{`
        @keyframes rhqRainFall {
          0% {
            transform: translate3d(2px, -120%, 0) rotate(12deg);
            opacity: 0;
          }
          20% {
            opacity: 0.85;
          }
          85% {
            opacity: 0.65;
          }
          100% {
            transform: translate3d(-4px, 240%, 0) rotate(12deg);
            opacity: 0;
          }
        }
        @keyframes rhqSnowDrift {
          0% {
            transform: translate3d(0, -100%, 0);
            opacity: 0;
          }
          30% {
            opacity: 0.85;
          }
          100% {
            transform: translate3d(-3px, 220%, 0);
            opacity: 0;
          }
        }
        @keyframes rhqStarTwinkle {
          0%, 100% {
            opacity: 0.35;
            transform: scale(0.85);
          }
          50% {
            opacity: 0.95;
            transform: scale(1.15);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .rhq-theme-effect-particle {
            animation: none !important;
            opacity: 0.35 !important;
          }
        }
      `}</style>
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={nextModeLabel}
        title={nextModeLabel}
        onClick={handleToggle}
        className={[
          "group relative inline-flex h-8 w-[84px] shrink-0 cursor-pointer items-center overflow-hidden rounded-full border p-0.5 transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70",
          isDark
            ? "border-slate-700/80 bg-[#0F1623] text-slate-200 shadow-inner hover:border-slate-600"
            : "border-[#E5E7EB] bg-[#FFFFFF] text-slate-700 shadow-xs hover:border-slate-300",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {/* Ambient track effect layer */}
        {defaultEffect === "rain" && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            {(bursting ? BURST_DROPS : RAIN_DROPS).map((drop, idx) => (
              <span
                key={`rain-${bursting ? "burst" : "idle"}-${idx}`}
                className={[
                  "rhq-theme-effect-particle absolute top-0 w-px rounded-full",
                  isDark ? "bg-sky-300/70" : "bg-sky-600/45",
                ].join(" ")}
                style={{
                  left: drop.left,
                  height: `${drop.height}px`,
                  opacity: drop.opacity,
                  animation: `rhqRainFall ${drop.duration} linear ${drop.delay} infinite`,
                }}
              />
            ))}
          </span>
        )}

        {defaultEffect === "snow" && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            {RAIN_DROPS.map((drop, idx) => (
              <span
                key={`snow-${idx}`}
                className={[
                  "rhq-theme-effect-particle absolute top-0 h-1 w-1 rounded-full",
                  isDark ? "bg-slate-200/75" : "bg-sky-500/50",
                ].join(" ")}
                style={{
                  left: drop.left,
                  animation: `rhqSnowDrift ${drop.duration} linear ${drop.delay} infinite`,
                }}
              />
            ))}
          </span>
        )}

        {defaultEffect === "stars" && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            {STAR_POINTS.map((star, idx) => (
              <span
                key={`star-${idx}`}
                className={[
                  "rhq-theme-effect-particle absolute h-1 w-1 rounded-full",
                  isDark ? "bg-amber-200/80" : "bg-amber-500/55",
                ].join(" ")}
                style={{
                  left: star.left,
                  top: star.top,
                  animation: `rhqStarTwinkle 1800ms ease-in-out ${star.delay} infinite`,
                }}
              />
            ))}
          </span>
        )}

        {/* Background light / dark track labels */}
        <span className="relative z-10 flex w-full items-center justify-between px-1.5">
          <Sun
            className={[
              "h-3.5 w-3.5 transition-opacity duration-200",
              isDark ? "text-slate-500 opacity-55" : "text-amber-500 opacity-0",
            ].join(" ")}
          />
          {defaultEffect === "rain" && (
            <CloudRain
              className={[
                "h-3 w-3 transition-all duration-200",
                bursting
                  ? isDark
                    ? "scale-110 text-sky-300 opacity-100"
                    : "scale-110 text-sky-600 opacity-100"
                  : isDark
                    ? "text-sky-400/60 opacity-65"
                    : "text-sky-600/50 opacity-60",
              ].join(" ")}
            />
          )}
          <Moon
            className={[
              "h-3.5 w-3.5 transition-opacity duration-200",
              isDark ? "text-sky-300 opacity-0" : "text-slate-400 opacity-60",
            ].join(" ")}
          />
        </span>

        {/* Sliding active thumb */}
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none absolute left-0.5 top-0.5 z-20 flex h-[26px] w-[26px] items-center justify-center rounded-full border transition-transform duration-200 ease-out",
            isDark
              ? "translate-x-[52px] border-sky-400/40 bg-[#172235] text-sky-300 shadow-sm"
              : "translate-x-0 border-[#E5E7EB] bg-[#FAFAFA] text-amber-500 shadow-xs",
          ].join(" ")}
        >
          {isDark ? (
            <Moon className="h-3.5 w-3.5" />
          ) : (
            <Sun className="h-3.5 w-3.5" />
          )}
        </span>
      </button>
    </>
  );
}

export default ThemeSwitch;

