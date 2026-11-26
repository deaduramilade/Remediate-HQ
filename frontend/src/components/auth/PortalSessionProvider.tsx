"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  fetchCurrentSession,
  logoutCurrentSession,
} from "@/lib/auth-client";
import type { SessionInfoResponse } from "@/types/grc";

interface PortalSessionContextValue {
  session: SessionInfoResponse | null;
  isLoading: boolean;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const PortalSessionContext = createContext<PortalSessionContextValue>({
  session: null,
  isLoading: true,
  refreshSession: async () => {},
  signOut: async () => {},
});

export function PortalSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, setSession] = useState<SessionInfoResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const current = await fetchCurrentSession();
      setSession(current);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await logoutCurrentSession();
    setSession(null);
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  return (
    <PortalSessionContext.Provider
      value={{ session, isLoading, refreshSession, signOut }}
    >
      {children}
    </PortalSessionContext.Provider>
  );
}

export function usePortalSession() {
  return useContext(PortalSessionContext);
}

