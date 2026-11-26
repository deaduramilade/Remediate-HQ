"use client";

import type React from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate } from "motion/react";
import "./otp-input.css";

/* ------------------------------------------------------------------ props -- */

export type OtpInputProps = {
  /** How many digits. A dash splits the row in half. */
  length?: number;
  /** Optional local comparison value when `verify` is omitted. */
  code?: string;
  /** Server/client verification callback: resolve `true` to pass, `false` to crack and reset. */
  verify?: (value: string) => boolean | void | Promise<boolean | void>;
  /** Light Enterprise ("light") or Dark Command-Center ("dark"). */
  theme?: "light" | "dark";
  /** Hint below the row; `false` hides it. */
  hint?: React.ReactNode | false;
  /** Focus the hidden input as soon as it mounts. */
  autoFocus?: boolean;
  /** Show blinking caret in the next empty slot. */
  caret?: boolean;
  /** Controlled external value (e.g., Dev Sandbox Fill Code or reset). */
  value?: string;
  /** Callback when digits change or reset. */
  onChange?: (value: string) => void;
  /** Disable input (e.g., while verifying or after 3-strike lockout). */
  disabled?: boolean;
  /** Optional external error / lockout message to display below the OTP row. */
  errorText?: string | null;
  /** Fired once verification succeeds. */
  onSuccess?: (value: string) => void;
};

/* ---------------------------------------------------------------- motion -- */

const OUT_EASE = [0.16, 1, 0.3, 1] as const;
/** How far a digit travels in or out. */
const TRAVEL = 24;
const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const W = 46;
const H = 58;
const TEETH = 15;
const AMP = 1.6;

const JAG: [number, number][] = Array.from({ length: TEETH + 1 }, (_, i) => {
  const edge = i === 0 || i === TEETH;
  const off = edge ? 0 : i % 2 ? AMP : -AMP;
  return [50 + (off / W) * 100, (i / TEETH) * 100];
});

const pct = (p: [number, number]) => `${p[0].toFixed(2)}% ${p[1].toFixed(2)}%`;
const CLIP_L = `polygon(0% 0%, ${JAG.map(pct).join(",")}, 0% 100%)`;
const CLIP_R = `polygon(100% 0%, ${JAG.map(pct).join(",")}, 100% 100%)`;
const CRACK_D = `M ${JAG.map(
  (p) => `${((p[0] / 100) * W).toFixed(2)} ${((p[1] / 100) * H).toFixed(2)}`
).join("L")}`;

const dirOf = (i: number) => (i % 2 === 0 ? 1 : -1);

type Cell = {
  el: HTMLDivElement;
  whole: HTMLDivElement;
  halves: HTMLDivElement[];
  digits: HTMLSpanElement[];
  crack: SVGSVGElement;
  path: SVGPathElement;
  ends: ({ x: number; y: number; rotate: number } | null)[];
};

type Status = "idle" | "ok" | "err";

/* -------------------------------------------------------------- component -- */

export default function OtpInput({
  length = 6,
  code,
  verify,
  theme = "light",
  hint,
  autoFocus = false,
  caret = true,
  value,
  onChange,
  disabled = false,
  errorText,
  onSuccess,
}: OtpInputProps) {
  const size = Math.max(2, Math.min(10, Math.round(length)));
  const half = Math.ceil(size / 2);

  const rowRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const cellsRef = useRef<Cell[]>([]);

  const valueRef = useRef("");
  const lockedRef = useRef(false);
  const statusRef = useRef<Status>("idle");
  const aliveRef = useRef(true);
  const [status, setStatus] = useState<Status>("idle");
  const [activeIndex, setActiveIndex] = useState(0);

  const verifyRef = useRef(verify);
  verifyRef.current = verify;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  function paintStates(cursorOverride?: number) {
    const focused =
      !disabled &&
      typeof document !== "undefined" &&
      document.activeElement === fieldRef.current;
    const len = valueRef.current.length;
    const targetSlot = Math.min(cursorOverride ?? len, size - 1);
    setActiveIndex(targetSlot);

    cellsRef.current.forEach((c, i) => {
      const s = statusRef.current;
      c.el.dataset.state =
        s === "ok"
          ? "ok"
          : s === "err"
            ? "err"
            : i === targetSlot && focused
              ? "focus"
              : "idle";
      c.el.dataset.filled = String(i < len);
    });
  }

  function setPhase(next: Status) {
    statusRef.current = next;
    setStatus(next);
  }

  function showDigit(i: number, char: string, delay = 0) {
    const c = cellsRef.current[i];
    if (!c) return;
    const from = dirOf(i) * TRAVEL;
    c.digits.forEach((d) => {
      d.textContent = char;
      animate(
        d,
        { y: [from, 0], opacity: [0, 1], filter: ["blur(4px)", "blur(0px)"] },
        { duration: 0.4, delay, ease: OUT_EASE }
      );
    });
    animate(
      c.el,
      { scale: [0.94, 1.04, 1] },
      { duration: 0.42, delay, ease: OUT_EASE }
    );
  }

  function hideDigit(i: number) {
    const c = cellsRef.current[i];
    if (!c) return;
    const to = dirOf(i) * TRAVEL;
    c.digits.forEach((d) => {
      animate(
        d,
        { y: [0, to], opacity: [1, 0], filter: ["blur(0px)", "blur(4px)"] },
        { duration: 0.22, ease: "easeIn" }
      );
      setTimeout(() => {
        if (valueRef.current.length <= i) d.textContent = "";
      }, 220);
    });
    animate(c.el, { scale: [1, 0.94, 1] }, { duration: 0.26, ease: OUT_EASE });
  }

  function clearDigit(i: number) {
    cellsRef.current[i]?.digits.forEach((d) => {
      d.textContent = "";
      d.style.opacity = "0";
      d.style.transform = "translateY(0px)";
      d.style.filter = "none";
    });
  }

  function applyNumericValue(nextRaw: string, triggerVerify: boolean) {
    const prev = valueRef.current;
    const next = nextRaw.replace(/\D/g, "").slice(0, size);
    if (fieldRef.current) fieldRef.current.value = next;
    if (next === prev) return;

    if (statusRef.current === "err") {
      setPhase("idle");
    }

    if (next.length > prev.length) {
      for (let i = prev.length; i < next.length; i += 1) {
        showDigit(i, next[i] ?? "", (i - prev.length) * 0.045);
      }
    } else if (next.length < prev.length) {
      for (let i = next.length; i < prev.length; i += 1) {
        hideDigit(i);
      }
    } else {
      for (let i = 0; i < next.length; i += 1) {
        if (prev[i] !== next[i]) {
          showDigit(i, next[i] ?? "", i * 0.025);
        }
      }
    }

    valueRef.current = next;
    onChangeRef.current?.(next);
    paintStates();

    if (triggerVerify && next.length === size && !disabled) {
      lockedRef.current = true;
      setTimeout(() => {
        if (aliveRef.current) void check(next);
      }, 280);
    }
  }

  function reset() {
    valueRef.current = "";
    if (fieldRef.current) fieldRef.current.value = "";
    setPhase("idle");
    lockedRef.current = false;
    cellsRef.current.forEach((c, i) => {
      clearDigit(i);
      c.whole.style.opacity = "";
    });
    onChangeRef.current?.("");
    paintStates(0);
    if (!disabled) {
      fieldRef.current?.focus({ preventScroll: true });
    }
  }

  async function succeed(verifiedValue: string) {
    setPhase("ok");
    lockedRef.current = true;
    paintStates();
    cellsRef.current.forEach((c, i) =>
      animate(
        c.el,
        { y: [0, -8, 0], scale: [1, 1.05, 1] },
        { duration: 0.5, delay: i * 0.045, ease: OUT_EASE }
      )
    );
    onSuccessRef.current?.(verifiedValue);
  }

  /* shells crack, hinge open, scatter within bounded stage padding, and reassemble empty */
  async function fail() {
    setPhase("err");
    lockedRef.current = true;
    paintStates();
    const cells = cellsRef.current;
    const last = cells.length - 1;
    const row = rowRef.current;

    if (row) {
      animate(
        row,
        { x: [0, -10, 9, -7, 5, -3, 0] },
        { duration: 0.45, ease: "easeInOut" }
      );
    }
    await wait(240);
    if (!aliveRef.current) return;

    cells.forEach((c, i) => {
      const len = c.path.getTotalLength();
      c.path.style.strokeWidth = "1.25";
      c.path.style.strokeDasharray = String(len);
      c.path.style.strokeDashoffset = String(len);
      c.crack.style.opacity = "1";
      animate(
        c.path,
        { strokeDashoffset: [len, 0] },
        { duration: 0.36, delay: i * 0.05, ease: [0.4, 0, 0.25, 1] }
      );
    });
    await wait(360 + last * 50 + 80);
    if (!aliveRef.current) return;

    cells.forEach((c, i) => {
      const [L, R] = c.halves;
      c.whole.style.opacity = "0";
      const o = {
        duration: 0.28,
        delay: i * 0.025,
        ease: [0.2, 0.9, 0.3, 1] as const,
      };
      animate(L, { x: [0, -3], rotate: [0, -6] }, o);
      animate(R, { x: [0, 3], rotate: [0, 6] }, o);
      animate(
        c.path,
        { opacity: [1, 0.35] },
        { duration: 0.28, delay: i * 0.025, ease: "easeOut" }
      );
    });
    await wait(280);
    if (!aliveRef.current) return;

    cells.forEach((c, i) => {
      const up = i % 2 === 0 ? -1 : 1;
      const push = 16 + i * 3;
      const [L, R] = c.halves;
      const o = {
        duration: 0.65,
        delay: i * 0.03,
        ease: [0.3, 0, 0.55, 1] as const,
      };
      animate(
        L,
        {
          x: [-3, -push * 0.6, -push],
          y: [0, up * 10, 36],
          rotate: [-6, up * -16, -34],
          scale: [1, 1, 0.9],
          opacity: [1, 1, 0],
        },
        o
      );
      animate(
        R,
        {
          x: [3, push * 0.6, push],
          y: [0, -up * 10, 36],
          rotate: [6, up * 16, 34],
          scale: [1, 1, 0.9],
          opacity: [1, 1, 0],
        },
        o
      );
      c.ends = [
        { x: -push, y: 36, rotate: -34 },
        { x: push, y: 36, rotate: 34 },
      ];
      animate(
        c.crack,
        { opacity: [1, 0] },
        { duration: 0.35, delay: i * 0.03, ease: "easeOut" }
      );
    });
    await wait(650 + last * 30 + 160);
    if (!aliveRef.current) return;

    cells.forEach((c, i) => {
      clearDigit(i);
      c.crack.style.opacity = "0";
      c.path.style.strokeWidth = "1.25";
      c.path.style.opacity = "1";
      c.halves.forEach((h, k) => {
        const e = c.ends[k] ?? { x: 0, y: 0, rotate: 0 };
        animate(
          h,
          {
            x: [e.x, 0],
            y: [e.y, 0],
            rotate: [e.rotate, 0],
            scale: [0.9, 1],
            opacity: [0, 1],
          },
          { duration: 0.48, delay: i * 0.03, ease: OUT_EASE }
        );
      });
      c.ends = [null, null];
    });
    await wait(520);
    if (aliveRef.current) reset();
  }

  async function check(candidate: string) {
    let ok = false;
    try {
      if (verifyRef.current) {
        const res = await verifyRef.current(candidate);
        ok = res !== false;
      } else if (code !== undefined) {
        ok = candidate === code;
      }
    } catch {
      ok = false;
    }
    if (!aliveRef.current) return;
    if (ok) void succeed(candidate);
    else void fail();
  }

  function onInput() {
    const field = fieldRef.current;
    if (!field) return;
    if (lockedRef.current || disabled) {
      field.value = valueRef.current;
      return;
    }
    applyNumericValue(field.value, true);
  }

  function onPaste(event: React.ClipboardEvent<HTMLInputElement>) {
    if (lockedRef.current || disabled) return;
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    event.preventDefault();
    applyNumericValue(pasted, true);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (lockedRef.current || disabled) return;
    const len = valueRef.current.length;

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      paintStates(Math.max(0, activeIndex - 1));
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      paintStates(Math.min(len, activeIndex + 1, size - 1));
      return;
    }

    if (event.key === "Backspace" && len > 0) {
      event.preventDefault();
      applyNumericValue(valueRef.current.slice(0, -1), false);
      return;
    }

    if (event.key === "Enter" && len === size) {
      event.preventDefault();
      lockedRef.current = true;
      void check(valueRef.current);
    }
  }

  /* Sync external controlled `value` (e.g., Dev Sandbox Fill Code button) */
  useEffect(() => {
    if (value === undefined) return;
    const sanitized = value.replace(/\D/g, "").slice(0, size);
    if (sanitized !== valueRef.current && !lockedRef.current) {
      applyNumericValue(sanitized, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, size]);

  /* Collect egg DOM refs on mount or length change */
  useLayoutEffect(() => {
    aliveRef.current = true;
    const row = rowRef.current;
    if (!row) return;
    cellsRef.current = Array.from(
      row.querySelectorAll<HTMLDivElement>(".potp__cell")
    ).map((el) => ({
      el,
      whole: el.querySelector<HTMLDivElement>(".potp__whole") as HTMLDivElement,
      halves: Array.from(el.querySelectorAll<HTMLDivElement>(".potp__half")),
      digits: Array.from(el.querySelectorAll<HTMLSpanElement>(".potp__digit")),
      crack: el.querySelector<SVGSVGElement>(".potp__crack") as SVGSVGElement,
      path: el.querySelector<SVGPathElement>(
        ".potp__crack path"
      ) as SVGPathElement,
      ends: [null, null],
    }));

    cellsRef.current.forEach((c, i) =>
      animate(
        c.el,
        { y: [10, 0], opacity: [0, 1], scale: [0.92, 1] },
        { duration: 0.45, delay: 0.04 + i * 0.045, ease: OUT_EASE }
      )
    );
    if (hintRef.current) {
      animate(
        hintRef.current,
        { y: [8, 0], opacity: [0, 1] },
        { duration: 0.45, delay: 0.35, ease: OUT_EASE }
      );
    }

    if (autoFocus && !disabled) {
      fieldRef.current?.focus({ preventScroll: true });
    }
    paintStates(0);

    return () => {
      aliveRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, autoFocus]);

  const defaultHint = `Enter the ${size}-digit passcode sent to your work email.`;

  return (
    <div
      className="potp"
      data-theme={theme}
      data-disabled={disabled ? "true" : "false"}
    >
      <div
        className="potp__stage"
        onMouseDown={(event) => {
          event.preventDefault();
          if (!disabled) {
            fieldRef.current?.focus({ preventScroll: true });
          }
        }}
      >
        <div ref={rowRef} className="potp__row">
          {Array.from({ length: size }, (_, i) => (
            <span key={i} className="potp__slot">
              {i === half && (
                <span className="potp__sep" aria-hidden="true">
                  -
                </span>
              )}
              <div className="potp__cell" data-state="idle" data-filled="false">
                <div className="potp__whole" aria-hidden="true">
                  <div className="potp__egg">
                    <span className="potp__digit" />
                  </div>
                </div>
                {[CLIP_L, CLIP_R].map((clip, k) => (
                  <div
                    key={k}
                    className="potp__half"
                    style={{ clipPath: clip }}
                  >
                    <div className="potp__egg">
                      <span className="potp__digit" />
                    </div>
                  </div>
                ))}
                <svg
                  className="potp__crack"
                  viewBox={`0 0 ${W} ${H}`}
                  aria-hidden="true"
                >
                  <path d={CRACK_D} />
                </svg>
                {caret && !disabled && (
                  <span className="potp__caret" aria-hidden="true" />
                )}
              </div>
            </span>
          ))}
        </div>

        <input
          ref={fieldRef}
          className="potp__field"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={size}
          disabled={disabled}
          aria-label={`${size}-digit one-time passcode`}
          spellCheck={false}
          onInput={onInput}
          onPaste={onPaste}
          onKeyDown={onKeyDown}
          onFocus={() => paintStates()}
          onBlur={() => paintStates()}
        />
      </div>

      {hint !== false && (
        <p ref={hintRef} className="potp__hint" role="status" aria-live="polite">
          {errorText ? (
            <span className="potp__hintErr">{errorText}</span>
          ) : status === "ok" ? (
            <span className="potp__hintOk">Passcode verified. Establishing session...</span>
          ) : status === "err" ? (
            <span className="potp__hintErr">Incorrect code. Please re-enter.</span>
          ) : (
            (hint ?? defaultHint)
          )}
        </p>
      )}
    </div>
  );
}

