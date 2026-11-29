"use client";

import { useAuthContext } from "@/features/frontend/auth/contexts/AuthContext";
import { getToken } from "@/lib/apiClient";
import { invalidateResources, queryKeys } from "@/lib/queryKeys";
import { attemptQueryOptions } from "@/lib/queryPolicy";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useCallback, useState } from "react";

export function useServerQuery<T>(key: QueryKey, queryFn: (signal: AbortSignal) => Promise<T>, enabled = true,
  options: Partial<typeof attemptQueryOptions> = {}) {
  const { sessionId, isAuthenticated } = useAuthContext();
  return useQuery({
    queryKey: queryKeys.scoped(sessionId, key),
    queryFn: ({ signal }) => queryFn(signal),
    enabled: isAuthenticated && enabled,
    ...options,
  });
}

export function useServerMutation<T, V>(mutationFn: (variables: V, assertSession: () => void) => Promise<T>, resources: readonly string[] = []) {
  const client = useQueryClient();
  const { sessionId, accessToken } = useAuthContext();
  return useMutation({
    mutationKey: ["session", sessionId],
    mutationFn: async (variables: V) => {
      const assertSession = () => {
        if (!accessToken || getToken() !== accessToken) throw new Error("Session changed. Please sign in again.");
      };
      assertSession();
      const result = await mutationFn(variables, assertSession);
      assertSession();
      return result;
    },
    retry: false,
    onSuccess: () => invalidateResources(client, sessionId, resources),
  });
}

export function useInvalidateResources() {
  const client = useQueryClient();
  const { sessionId } = useAuthContext();
  return useCallback((resources: readonly string[]) => invalidateResources(client, sessionId, resources), [client, sessionId]);
}

export function useAttemptQuery<T>(key: QueryKey, queryFn: (signal: AbortSignal) => Promise<T>, enabled = true) {
  const [instance] = useState(() => crypto.randomUUID());
  const [attempt, setAttempt] = useState(0);
  const query = useServerQuery([...key, { instance, attempt }], queryFn, enabled, attemptQueryOptions);
  const resetAttempt = useCallback(() => setAttempt(value => value + 1), []);
  return { ...query, resetAttempt };
}
