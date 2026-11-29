import type { QueryClient } from "@tanstack/react-query";

export const attemptQueryOptions = {
  staleTime: Infinity,
  meta: { attempt: true },
  refetchOnMount: false,
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
} as const;

export function shouldRetryQuery(failureCount: number, error: Error & { status?: number; }) {
  return failureCount < 1 && error.name !== "AbortError" && (!error.status || error.status >= 500);
}

export function clearSessionCache(client: QueryClient) {
  // Cancellation propagates synchronously; clear also destroys inactive queries.
  void client.cancelQueries();
  client.clear();
}
