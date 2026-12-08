"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import {
  fetchCurrentSession,
  flushPresenceKeepalive,
  logoutCurrentSession,
  resumeLockedSession,
  sendPresenceHeartbeat,
} from "@/lib/auth-client";
import { fetchAdminPresence } from "@/lib/grc-client";
import {
  playAuthRedirectCue,
  playSignOutCue,
  setSoundEnabled,
} from "@/lib/sound-cues";
import type {
  AdminPresenceOverviewResponse,
  SessionInfoResponse,
  WorkTimerState,
} from "@/types/grc";

const STATIC_DEBOUNCE_MS = 10_000;
const ACTIVE_PING_THROTTLE_MS = 25_000;
const STATIC_TICK_INTERVAL_MS = 30_000;
const MAX_STATIC_TICK_SECONDS = 90;
const MAX_AWAY_FLUSH_SECONDS = 300;

interface PortalSessionContextValue {
  session: SessionInfoResponse | null;
  isLoading: boolean;
  lockRemainingSeconds: number;
  absoluteRemainingSeconds: number;
  isSessionLocked: boolean;
  workTimerState: WorkTimerState;
  adminPresence: AdminPresenceOverviewResponse | null;
  refreshSession: (options?: { silent?: boolean }) => Promise<void>;
  updateSessionSnapshot: (nextSession: SessionInfoResponse) => void;
  refreshAdminPresence: () => Promise<void>;
  resumeSession: (turnstileToken: string) => Promise<SessionInfoResponse>;
  signOut: () => Promise<void>;
}

const PortalSessionContext = createContext<PortalSessionContextValue>({
  session: null,
  isLoading: true,
  lockRemainingSeconds: 0,
  absoluteRemainingSeconds: 0,
  isSessionLocked: false,
  workTimerState: "active_input",
  adminPresence: null,
  refreshSession: async () => {},
  updateSessionSnapshot: () => {},
  refreshAdminPresence: async () => {},
  resumeSession: async () => {
    throw new Error("PortalSessionProvider is not mounted.");
  },
  signOut: async () => {},
});

export function PortalSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/dashboard";
  const [session, setSession] = useState<SessionInfoResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [syncedAtMs, setSyncedAtMs] = useState<number>(() => Date.now());
  const [lockRemainingSeconds, setLockRemainingSeconds] = useState(0);
  const [absoluteRemainingSeconds, setAbsoluteRemainingSeconds] = useState(0);
  const [adminPresence, setAdminPresence] =
    useState<AdminPresenceOverviewResponse | null>(null);
  const [workTimerState, setWorkTimerState] =
    useState<WorkTimerState>("active_input");
  const boundarySyncedRef = useRef(false);
  const oauthSoundHandledRef = useRef(false);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const workTimerStateRef = useRef<WorkTimerState>("active_input");
  const staticAnchorMsRef = useRef<number | null>(null);
  const awayAnchorMsRef = useRef<number | null>(null);
  const lastActivePingMsRef = useRef<number>(0);
  const staticDebounceTimerRef = useRef<number | null>(null);
  const flushedOnUnloadRef = useRef<boolean>(false);
  const sessionRef = useRef<SessionInfoResponse | null>(null);
  sessionRef.current = session;

  const applySessionSnapshot = useCallback((nextSession: SessionInfoResponse | null) => {
    setSession(nextSession);
    setSyncedAtMs(Date.now());
    boundarySyncedRef.current = false;
    if (!nextSession) {
      setLockRemainingSeconds(0);
      setAbsoluteRemainingSeconds(0);
      setAdminPresence(null);
      return;
    }
    if (typeof nextSession.user.sound_enabled === "boolean") {
      setSoundEnabled(nextSession.user.sound_enabled);
    }
    setLockRemainingSeconds(
      nextSession.is_locked ? 0 : Math.max(0, nextSession.lock_remaining_seconds)
    );
    setAbsoluteRemainingSeconds(Math.max(0, nextSession.remaining_seconds));
  }, []);

  const refreshSession = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (!silent) {
        setIsLoading(true);
      }
      try {
        const current = await fetchCurrentSession();
        applySessionSnapshot(current);
      } finally {
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [applySessionSnapshot]
  );

  const resumeSession = useCallback(
    async (turnstileToken: string): Promise<SessionInfoResponse> => {
      const updated = await resumeLockedSession(turnstileToken);
      applySessionSnapshot(updated);
      return updated;
    },
    [applySessionSnapshot]
  );

  const isSessionLocked = Boolean(
    session && (session.is_locked || lockRemainingSeconds <= 0)
  );
  const isSessionLockedRef = useRef(isSessionLocked);
  isSessionLockedRef.current = isSessionLocked;

  const setTimerMode = useCallback((nextMode: WorkTimerState) => {
    if (workTimerStateRef.current !== nextMode) {
      workTimerStateRef.current = nextMode;
      setWorkTimerState(nextMode);
    }
  }, []);

  const signOut = useCallback(async () => {
    const activeSess = sessionRef.current;
    if (activeSess && !isSessionLockedRef.current) {
      const anchor = staticAnchorMsRef.current ?? awayAnchorMsRef.current;
      staticAnchorMsRef.current = null;
      awayAnchorMsRef.current = null;
      if (anchor !== null) {
        const elapsed = Math.min(
          MAX_AWAY_FLUSH_SECONDS,
          Math.max(0, Math.floor((Date.now() - anchor) / 1000))
        );
        if (elapsed > 0) {
          flushPresenceKeepalive({
            currentRoute: pathnameRef.current,
            eventType: "away_flush",
            clientElapsedSeconds: elapsed,
          });
        }
      }
    }
    playSignOutCue();
    await logoutCurrentSession();
    applySessionSnapshot(null);
  }, [applySessionSnapshot]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  // Handle OAuth callback redirect cue (?auth_event=sign_in|sign_up) once authenticated
  useEffect(() => {
    if (!session || oauthSoundHandledRef.current || typeof window === "undefined") {
      return;
    }
    const url = new URL(window.location.href);
    const authEvent = url.searchParams.get("auth_event");
    if (authEvent === "sign_in" || authEvent === "sign_up") {
      oauthSoundHandledRef.current = true;
      url.searchParams.delete("auth_event");
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      playAuthRedirectCue(authEvent);
    }
  }, [session]);

  useEffect(() => {
    const handleSessionEvent = () => {
      void refreshSession({ silent: true });
    };
    window.addEventListener("rhq:session-locked", handleSessionEvent);
    window.addEventListener("rhq:session-expired", handleSessionEvent);
    return () => {
      window.removeEventListener("rhq:session-locked", handleSessionEvent);
      window.removeEventListener("rhq:session-expired", handleSessionEvent);
    };
  }, [refreshSession]);

  useEffect(() => {
    if (!session) return;

    const tick = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - syncedAtMs) / 1000));
      const nextLockRem = session.is_locked
        ? 0
        : Math.max(0, session.lock_remaining_seconds - elapsed);
      const nextAbsRem = Math.max(0, session.remaining_seconds - elapsed);

      setLockRemainingSeconds(nextLockRem);
      setAbsoluteRemainingSeconds(nextAbsRem);

      if (
        !boundarySyncedRef.current &&
        ((nextLockRem === 0 && !session.is_locked) || nextAbsRem === 0)
      ) {
        boundarySyncedRef.current = true;
        void refreshSession({ silent: true });
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [session, syncedAtMs, refreshSession]);

  // Activity-responsive work-time & presence tracking:
  // - Resets timer with 0-credit presence pings while typing/moving/scrolling.
  // - Counts bounded seconds when static (>10s idle), away (blur/hidden), or closing tab.
  useEffect(() => {
    if (!session || isSessionLocked) {
      if (staticDebounceTimerRef.current !== null) {
        window.clearTimeout(staticDebounceTimerRef.current);
        staticDebounceTimerRef.current = null;
      }
      staticAnchorMsRef.current = null;
      awayAnchorMsRef.current = null;
      return;
    }

    let active = true;

    const armStaticDebounce = () => {
      if (staticDebounceTimerRef.current !== null) {
        window.clearTimeout(staticDebounceTimerRef.current);
      }
      staticDebounceTimerRef.current = window.setTimeout(() => {
        if (!active || document.visibilityState !== "visible") return;
        if (staticAnchorMsRef.current === null) {
          staticAnchorMsRef.current = Date.now();
        }
        setTimerMode("static_counting");
      }, STATIC_DEBOUNCE_MS);
    };

    const sendActiveResetPing = (force: boolean) => {
      if (!active || document.visibilityState !== "visible") return;
      const now = Date.now();
      if (!force && now - lastActivePingMsRef.current < ACTIVE_PING_THROTTLE_MS) {
        return;
      }
      lastActivePingMsRef.current = now;
      void sendPresenceHeartbeat(pathnameRef.current, undefined, {
        eventType: "active_input",
        clientElapsedSeconds: 0,
      }).catch(() => {
        // Session expiration/lock events are handled via refreshSession on API failures
      });
    };

    const handleUserInput = () => {
      if (!active || document.visibilityState !== "visible") return;
      flushedOnUnloadRef.current = false;
      staticAnchorMsRef.current = null;
      awayAnchorMsRef.current = null;
      setTimerMode("active_input");
      armStaticDebounce();
      sendActiveResetPing(false);
    };

    const flushStaticWindow = (eventType: "static_tick" | "away_flush") => {
      if (staticAnchorMsRef.current === null) return;
      const elapsed = Math.min(
        MAX_STATIC_TICK_SECONDS,
        Math.max(0, Math.floor((Date.now() - staticAnchorMsRef.current) / 1000))
      );
      staticAnchorMsRef.current =
        eventType === "static_tick" ? Date.now() : null;
      if (elapsed <= 0) return;

      if (eventType === "away_flush") {
        flushPresenceKeepalive({
          currentRoute: pathnameRef.current,
          eventType: "away_flush",
          clientElapsedSeconds: elapsed,
        });
      } else {
        void sendPresenceHeartbeat(pathnameRef.current, undefined, {
          eventType: "static_tick",
          clientElapsedSeconds: elapsed,
        }).catch(() => {});
      }
    };

    const handleAwayTransition = () => {
      if (staticDebounceTimerRef.current !== null) {
        window.clearTimeout(staticDebounceTimerRef.current);
        staticDebounceTimerRef.current = null;
      }
      setTimerMode("away");
      flushStaticWindow("away_flush");
      if (awayAnchorMsRef.current === null) {
        awayAnchorMsRef.current = Date.now();
      }
    };

    const handleReturnToFocus = () => {
      if (!active || document.visibilityState !== "visible") return;
      flushedOnUnloadRef.current = false;
      const awayAnchor = awayAnchorMsRef.current;
      awayAnchorMsRef.current = null;
      staticAnchorMsRef.current = null;
      setTimerMode("active_input");
      armStaticDebounce();

      if (awayAnchor !== null) {
        const elapsed = Math.min(
          MAX_AWAY_FLUSH_SECONDS,
          Math.max(0, Math.floor((Date.now() - awayAnchor) / 1000))
        );
        if (elapsed > 0) {
          lastActivePingMsRef.current = Date.now();
          void sendPresenceHeartbeat(pathnameRef.current, undefined, {
            eventType: "away_flush",
            clientElapsedSeconds: elapsed,
          }).catch(() => {});
          return;
        }
      }
      sendActiveResetPing(true);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        handleAwayTransition();
      } else {
        handleReturnToFocus();
      }
    };

    const handleTabClose = () => {
      if (flushedOnUnloadRef.current) return;
      flushedOnUnloadRef.current = true;
      const anchor = staticAnchorMsRef.current ?? awayAnchorMsRef.current;
      staticAnchorMsRef.current = null;
      awayAnchorMsRef.current = null;
      const elapsed = anchor
        ? Math.min(
            MAX_AWAY_FLUSH_SECONDS,
            Math.max(0, Math.floor((Date.now() - anchor) / 1000))
          )
        : 0;
      flushPresenceKeepalive({
        currentRoute: pathnameRef.current,
        eventType: "tab_close",
        clientElapsedSeconds: elapsed,
      });
    };

    // Initial active arrival state
    setTimerMode("active_input");
    armStaticDebounce();
    sendActiveResetPing(true);

    const staticInterval = window.setInterval(() => {
      if (!active || document.visibilityState !== "visible") return;
      if (staticAnchorMsRef.current !== null) {
        flushStaticWindow("static_tick");
      }
    }, STATIC_TICK_INTERVAL_MS);

    const inputEvents: Array<keyof WindowEventMap> = [
      "mousemove",
      "keydown",
      "pointerdown",
      "scroll",
      "wheel",
      "touchstart",
    ];
    for (const evName of inputEvents) {
      window.addEventListener(evName, handleUserInput, { passive: true });
    }
    window.addEventListener("blur", handleAwayTransition);
    window.addEventListener("focus", handleReturnToFocus);
    window.addEventListener("pagehide", handleTabClose);
    window.addEventListener("beforeunload", handleTabClose);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      if (staticDebounceTimerRef.current !== null) {
        window.clearTimeout(staticDebounceTimerRef.current);
        staticDebounceTimerRef.current = null;
      }
      window.clearInterval(staticInterval);
      for (const evName of inputEvents) {
        window.removeEventListener(evName, handleUserInput);
      }
      window.removeEventListener("blur", handleAwayTransition);
      window.removeEventListener("focus", handleReturnToFocus);
      window.removeEventListener("pagehide", handleTabClose);
      window.removeEventListener("beforeunload", handleTabClose);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [session?.session_id, isSessionLocked, setTimerMode]);

  const isPrivileged = Boolean(
    session && (session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN")
  );

  const refreshAdminPresence = useCallback(async () => {
    if (!session || isSessionLocked || !isPrivileged) {
      return;
    }
    try {
      const data = await fetchAdminPresence();
      setAdminPresence(data);
    } catch {
      // Ignore transient poll errors cleanly
    }
  }, [session, isSessionLocked, isPrivileged]);

  // Reset to active_input, update live module route, and immediately sync Admin presence on navigation
  useEffect(() => {
    if (!session || isSessionLocked) return;
    staticAnchorMsRef.current = null;
    awayAnchorMsRef.current = null;
    setTimerMode("active_input");
    lastActivePingMsRef.current = Date.now();
    if (document.visibilityState === "visible") {
      void sendPresenceHeartbeat(pathname, undefined, {
        eventType: "active_input",
        clientElapsedSeconds: 0,
      })
        .then(() => {
          if (isPrivileged) void refreshAdminPresence();
        })
        .catch(() => {});
    }
  }, [session?.session_id, isSessionLocked, pathname, setTimerMode, isPrivileged, refreshAdminPresence]);

  // Shared live Admin / Super-Admin presence poll (15s)
  useEffect(() => {
    if (!session || isSessionLocked || !isPrivileged) {
      setAdminPresence(null);
      return;
    }

    void refreshAdminPresence();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshAdminPresence();
      }
    }, 15_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshAdminPresence();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [session?.session_id, isSessionLocked, isPrivileged, refreshAdminPresence]);

  return (
    <PortalSessionContext.Provider
      value={{
        session,
        isLoading,
        lockRemainingSeconds,
        absoluteRemainingSeconds,
        isSessionLocked,
        workTimerState,
        adminPresence,
        refreshSession,
        updateSessionSnapshot: applySessionSnapshot,
        refreshAdminPresence,
        resumeSession,
        signOut,
      }}
    >
      {children}
    </PortalSessionContext.Provider>
  );
}

export function usePortalSession() {
  return useContext(PortalSessionContext);
}
