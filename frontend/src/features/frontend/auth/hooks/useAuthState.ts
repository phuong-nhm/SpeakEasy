"use client";

import profileAccountService from "@/features/frontend/profile/services/profileAccountService";
import { AUTH_STATE_CHANGED_EVENT, clearToken, decodeJwtRoles, getToken } from "@/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { clearSessionCache } from "@/lib/queryPolicy";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { mapProfileToUser } from "../services/authService";

export function useAuthState() {
  const client = useQueryClient();
  const [session, setSession] = useState({ token: null as string | null, id: "anonymous", initialized: false });
  const sessionRef = useRef(session);

  const syncSession = useCallback(() => {
    const token = getToken();
    if (!sessionRef.current.initialized || sessionRef.current.token !== token) {
      const next = { token, id: crypto.randomUUID(), initialized: true };
      sessionRef.current = next;
      clearSessionCache(client);
      setSession(next);
    }
    return sessionRef.current;
  }, [client]);

  useEffect(() => {
    syncSession();
    window.addEventListener(AUTH_STATE_CHANGED_EVENT, syncSession);
    window.addEventListener("storage", syncSession);
    return () => {
      window.removeEventListener(AUTH_STATE_CHANGED_EVENT, syncSession);
      window.removeEventListener("storage", syncSession);
    };
  }, [syncSession]);

  const profile = useQuery({
    queryKey: queryKeys.scoped(session.id, queryKeys.profile),
    queryFn: ({ signal }) => profileAccountService.getMyProfile(signal),
    enabled: !!session.token,
  });

  const establishSession = useCallback(async () => {
    const next = syncSession();
    if (!next.token) throw new Error("No active session.");
    const data = await client.fetchQuery({
      queryKey: queryKeys.scoped(next.id, queryKeys.profile),
      queryFn: ({ signal }) => profileAccountService.getMyProfile(signal),
    });
    if (getToken() !== next.token) throw new Error("Session changed.");
    return mapProfileToUser(data);
  }, [client, syncSession]);

  const logout = useCallback(() => { clearToken(); syncSession(); }, [syncSession]);
  const roles = session.token ? decodeJwtRoles(session.token) : [];
  const currentUser = session.token && profile.data ? mapProfileToUser(profile.data) : null;

  return {
    currentUser,
    accessToken: session.token,
    sessionId: session.id,
    roles,
    isInitialized: session.initialized && (!session.token || !profile.isPending),
    isAuthenticated: Boolean(currentUser && session.token),
    isAdmin: roles.includes("admin"),
    isManager: roles.includes("Manager"),
    establishSession,
    logout,
  };
}
