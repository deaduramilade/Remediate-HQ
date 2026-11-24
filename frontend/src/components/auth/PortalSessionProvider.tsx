"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  fetchCurrentSession,
  logoutCurrentSession,
  resumeLockedSession,
} from "@/lib/auth-client";
import type { SessionInfoResponse } from "@/types/grc";

interface PortalSessionContextValue {
  session: SessionInfoResponse | null;
  isLoading: boolean;
  lockRemainingSeconds: number;
  absoluteRemainingSeconds: number;
  isSessionLocked: boolean;
  refreshSession: (options?: { silent?: boolean }) => Promise<void>;
  resumeSession: (turnstileToken: string) => Promise<SessionInfoResponse>;
  signOut: () => Promise<void>;
}

const PortalSessionContext = createContext<PortalSessionContextValue>({
  session: null,
  isLoading: true,
  lockRemainingSeconds: 0,
  absoluteRemainingSeconds: 0,
  isSessionLocked: false,
  refreshSession: async () => {},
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
  const [session, setSession] = useState<SessionInfoResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [syncedAtMs, setSyncedAtMs] = useState<number>(() => Date.now());
  const [lockRemainingSeconds, setLockRemainingSeconds] = useState(0);
  const [absoluteRemainingSeconds, setAbsoluteRemainingSeconds] = useState(0);
  const boundarySyncedRef = useRef(false);

  const applySessionSnapshot = useCallback((nextSession: SessionInfoResponse | null) => {
    setSession(nextSession);
    setSyncedAtMs(Date.now());
    boundarySyncedRef.current = false;
    if (!nextSession) {
      setLockRemainingSeconds(0);
      setAbsoluteRemainingSeconds(0);
      return;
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
    await logoutCurrentSession();
    applySessionSnapshot(null);
  }, [applySessionSnapshot]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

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

  return (
    <PortalSessionContext.Provider
      value={{
        session,
        isLoading,
        lockRemainingSeconds,
        absoluteRemainingSeconds,
        isSessionLocked,
        refreshSession,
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
