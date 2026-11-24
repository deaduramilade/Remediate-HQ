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
} from "@/types/grc";

interface PortalSessionContextValue {
  session: SessionInfoResponse | null;
  isLoading: boolean;
  lockRemainingSeconds: number;
  absoluteRemainingSeconds: number;
  isSessionLocked: boolean;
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
  const boundarySyncedRef = useRef(false);
  const oauthSoundHandledRef = useRef(false);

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

  const signOut = useCallback(async () => {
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

  const isSessionLocked = Boolean(
    session && (session.is_locked || lockRemainingSeconds <= 0)
  );

  // Active heartbeat on route change & every 30s while visible
  useEffect(() => {
    if (!session || isSessionLocked) return;
    let active = true;

    const ping = async () => {
      if (!active || document.visibilityState !== "visible") return;
      try {
        await sendPresenceHeartbeat(pathname);
      } catch {
        // Session expiration/lock events are handled via refreshSession on API failures
      }
    };

    void ping();
    const timer = window.setInterval(() => void ping(), 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void ping();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [session?.session_id, isSessionLocked, pathname]);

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
