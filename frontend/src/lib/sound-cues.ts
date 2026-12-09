"use client";

const SOUND_PREF_STORAGE_KEY = "rhq-sound-enabled";

let sharedAudioCtx: AudioContext | null = null;
let pendingGestureCleanup: (() => void) | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function getSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(SOUND_PREF_STORAGE_KEY);
    if (raw === "false" || raw === "0") return false;
    return true;
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_PREF_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage restriction errors
  }
}

function scheduleTone(
  ctx: AudioContext,
  options: {
    frequency: number;
    endFrequency?: number;
    startOffsetSec: number;
    durationSec: number;
    peakGain: number;
    waveform?: OscillatorType;
    filterHz?: number;
  }
): void {
  const {
    frequency,
    endFrequency,
    startOffsetSec,
    durationSec,
    peakGain,
    waveform = "sine",
    filterHz = 2400,
  } = options;

  const t0 = ctx.currentTime + Math.max(0, startOffsetSec);
  const tEnd = t0 + durationSec;

  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = waveform;
  osc.frequency.setValueAtTime(frequency, t0);
  if (endFrequency && endFrequency !== frequency) {
    osc.frequency.exponentialRampToValueAtTime(endFrequency, tEnd);
  }

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(filterHz, t0);
  filter.Q.setValueAtTime(1.1, t0);

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(t0);
  osc.stop(tEnd + 0.02);
}

function withUnlockedAudio(playFn: (ctx: AudioContext) => void): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === "running") {
    try {
      playFn(ctx);
      return true;
    } catch {
      return false;
    }
  }

  ctx
    .resume()
    .then(() => {
      if (ctx.state === "running") {
        playFn(ctx);
      }
    })
    .catch(() => {
      // Autoplay blocked prior to gesture; caller may arm gesture replay
    });
  return false;
}

/**
 * Play a warm ascending harmonic chime when signing in.
 */
export function playSignInCue(options?: { force?: boolean }): boolean {
  if (!options?.force && !getSoundEnabled()) return false;
  return withUnlockedAudio((ctx) => {
    scheduleTone(ctx, {
      frequency: 587.33, // D5
      startOffsetSec: 0,
      durationSec: 0.24,
      peakGain: 0.075,
      waveform: "sine",
      filterHz: 2600,
    });
    scheduleTone(ctx, {
      frequency: 880.0, // A5
      startOffsetSec: 0.09,
      durationSec: 0.34,
      peakGain: 0.075,
      waveform: "triangle",
      filterHz: 2200,
    });
    scheduleTone(ctx, {
      frequency: 1174.66, // D6 shimmer
      startOffsetSec: 0.14,
      durationSec: 0.36,
      peakGain: 0.032,
      waveform: "sine",
      filterHz: 2400,
    });
  });
}

/**
 * Play a bright two-step welcoming confirmation chord when a new account signs up.
 */
export function playSignUpCue(options?: { force?: boolean }): boolean {
  if (!options?.force && !getSoundEnabled()) return false;
  return withUnlockedAudio((ctx) => {
    scheduleTone(ctx, {
      frequency: 523.25, // C5
      startOffsetSec: 0,
      durationSec: 0.26,
      peakGain: 0.07,
      waveform: "sine",
      filterHz: 2600,
    });
    scheduleTone(ctx, {
      frequency: 783.99, // G5
      startOffsetSec: 0.04,
      durationSec: 0.28,
      peakGain: 0.055,
      waveform: "triangle",
      filterHz: 2200,
    });
    scheduleTone(ctx, {
      frequency: 659.25, // E5
      startOffsetSec: 0.13,
      durationSec: 0.34,
      peakGain: 0.065,
      waveform: "sine",
      filterHz: 2600,
    });
    scheduleTone(ctx, {
      frequency: 1046.5, // C6
      startOffsetSec: 0.16,
      durationSec: 0.42,
      peakGain: 0.06,
      waveform: "sine",
      filterHz: 2800,
    });
  });
}

/**
 * Soft descending marimba-like cadence for sign-out (distinctly NOT a flat buzzer "beep").
 */
export function playSignOutCue(options?: { force?: boolean }): boolean {
  if (!options?.force && !getSoundEnabled()) return false;
  return withUnlockedAudio((ctx) => {
    // Filtered wood/marimba pulse stepping gently downward (C5 -> A4 -> E4)
    scheduleTone(ctx, {
      frequency: 523.25,
      endFrequency: 493.88,
      startOffsetSec: 0,
      durationSec: 0.2,
      peakGain: 0.085,
      waveform: "triangle",
      filterHz: 1250,
    });
    scheduleTone(ctx, {
      frequency: 440.0,
      endFrequency: 392.0,
      startOffsetSec: 0.1,
      durationSec: 0.24,
      peakGain: 0.07,
      waveform: "sine",
      filterHz: 1150,
    });
    scheduleTone(ctx, {
      frequency: 329.63,
      endFrequency: 293.66,
      startOffsetSec: 0.21,
      durationSec: 0.32,
      peakGain: 0.06,
      waveform: "sine",
      filterHz: 1000,
    });
  });
}

/**
 * Subtle corner-banner chime when another admin joins or leaves work.
 */
export function playAdminPresenceCue(eventType: "login" | "logout"): boolean {
  if (!getSoundEnabled()) return false;
  return withUnlockedAudio((ctx) => {
    if (eventType === "login") {
      scheduleTone(ctx, {
        frequency: 698.46, // F5
        startOffsetSec: 0,
        durationSec: 0.18,
        peakGain: 0.032,
        waveform: "sine",
        filterHz: 1900,
      });
      scheduleTone(ctx, {
        frequency: 932.33, // Bb5
        startOffsetSec: 0.07,
        durationSec: 0.22,
        peakGain: 0.03,
        waveform: "sine",
        filterHz: 1900,
      });
      return;
    }

    scheduleTone(ctx, {
      frequency: 493.88, // B4
      startOffsetSec: 0,
      durationSec: 0.18,
      peakGain: 0.03,
      waveform: "triangle",
      filterHz: 1150,
    });
    scheduleTone(ctx, {
      frequency: 369.99, // F#4
      startOffsetSec: 0.08,
      durationSec: 0.22,
      peakGain: 0.028,
      waveform: "sine",
      filterHz: 1000,
    });
  });
}

/**
 * After an OAuth redirect, browsers may suspend AudioContext until first gesture.
 * Try immediately; if suspended, play on the very first pointer or keyboard interaction.
 */
export function playAuthRedirectCue(authEvent: "sign_in" | "sign_up"): void {
  if (!getSoundEnabled() || typeof window === "undefined") return;
  if (pendingGestureCleanup) {
    pendingGestureCleanup();
    pendingGestureCleanup = null;
  }

  const played = authEvent === "sign_up" ? playSignUpCue() : playSignInCue();
  if (played) return;

  const triggerOnGesture = () => {
    cleanup();
    if (authEvent === "sign_up") {
      playSignUpCue();
    } else {
      playSignInCue();
    }
  };

  const cleanup = () => {
    window.removeEventListener("pointerdown", triggerOnGesture);
    window.removeEventListener("keydown", triggerOnGesture);
    pendingGestureCleanup = null;
  };

  pendingGestureCleanup = cleanup;
  window.addEventListener("pointerdown", triggerOnGesture, { once: true });
  window.addEventListener("keydown", triggerOnGesture, { once: true });
}

/**
 * Playful, crisp 3-note ascending chime when a case submission "goodie box" pops open.
 * Respects the user's sound preference in /settings.
 */
export function playCaseSubmittedChime(): boolean {
  if (!getSoundEnabled()) return false;
  return withUnlockedAudio((ctx) => {
    scheduleTone(ctx, {
      frequency: 523.25, // C5
      startOffsetSec: 0,
      durationSec: 0.14,
      peakGain: 0.032,
      waveform: "triangle",
      filterHz: 2200,
    });
    scheduleTone(ctx, {
      frequency: 659.25, // E5
      startOffsetSec: 0.08,
      durationSec: 0.16,
      peakGain: 0.034,
      waveform: "triangle",
      filterHz: 2400,
    });
    scheduleTone(ctx, {
      frequency: 783.99, // G5
      endFrequency: 1046.5, // C6 sparkle lift
      startOffsetSec: 0.16,
      durationSec: 0.28,
      peakGain: 0.036,
      waveform: "sine",
      filterHz: 2800,
    });
  });
}
