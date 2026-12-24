import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "#app/lib/api-error";

/** How long cached queries stay fresh. */
const STALE_TIME_MS = 60 * 1000;
/** On the server a request's cache must not outlive the request (React Query keeps it forever there by default). */
const SERVER_GC_TIME_MS = 0;
const MAX_RETRIES = 3;

/** An answer below 500 (not found, not allowed) is a verdict: asking again only delays saying so. */
export function shouldRetry(failures: number, error: Error): boolean {
  return failures < MAX_RETRIES && !(error instanceof ApiError && error.status < 500);
}

/**
 * A new QueryClient. Each router gets its own: one per request on the server, so nothing one
 * request cached can reach another user's page, and one for the whole session in the browser.
 */
export function createQueryClient(isServer: boolean = typeof window === "undefined"): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        ...(isServer ? { gcTime: SERVER_GC_TIME_MS } : { retry: shouldRetry }),
      },
    },
  });
}
