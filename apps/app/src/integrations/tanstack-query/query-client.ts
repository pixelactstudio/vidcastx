import { QueryClient } from "@tanstack/react-query";

/** How long cached queries stay fresh. */
const STALE_TIME_MS = 60 * 1000;
/** On the server a request's cache must not outlive the request (React Query keeps it forever there by default). */
const SERVER_GC_TIME_MS = 0;

/**
 * A new QueryClient. Each router gets its own: one per request on the server, so nothing one
 * request cached can reach another user's page, and one for the whole session in the browser.
 */
export function createQueryClient(isServer: boolean = typeof window === "undefined"): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        ...(isServer ? { gcTime: SERVER_GC_TIME_MS } : {}),
      },
    },
  });
}
