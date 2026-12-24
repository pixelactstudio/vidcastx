import type { Treaty } from "@elysiajs/eden";
import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { ApiError, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** How many deliveries the log shows at first, and adds with "Load more". */
export const DELIVERY_PAGE = 50;

type WebhookItem = ReturnType<(typeof api.api.v1)["webhooks"]>;

/** One endpoint as its own page reads it: with how its deliveries go. */
export type WebhookDetail = Treaty.Data<WebhookItem["get"]>;

/** One row of an endpoint's delivery log. */
export type WebhookDelivery = Treaty.Data<WebhookItem["deliveries"]["get"]>["deliveries"][number];

/** What narrows a delivery log; an unset field means everything. */
export interface DeliveryFilters {
  eventType?: string;
  status?: WebhookDelivery["status"];
}

/** A refusal or a missing endpoint does not change on asking again; only the server's own failures are retried. */
function retryServerFailures(failures: number, error: unknown): boolean {
  return !(error instanceof ApiError && error.status < 500) && failures < 3;
}

export function webhooksQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.developers(orgId), "webhooks"] as const,
    queryFn: async () => unwrap(await api.api.v1.webhooks.get()).webhooks,
    retry: retryServerFailures,
  });
}

/** How often an endpoint's health and its open deliveries are read again: they retry in the background. */
const DELIVERY_POLL_MS = 10_000;

/** One endpoint with how its deliveries go. */
export function webhookQueryOptions(orgId: string, webhookId: string) {
  return queryOptions({
    queryKey: [...queryKeys.developers(orgId), "webhooks", webhookId, "detail"] as const,
    queryFn: async () => unwrap(await api.api.v1.webhooks({ id: webhookId }).get()),
    retry: retryServerFailures,
    refetchInterval: DELIVERY_POLL_MS,
  });
}

/** One delivery; read again while it is still being sent. */
export function deliveryQueryOptions(orgId: string, webhookId: string, deliveryId: string) {
  return queryOptions({
    queryKey: [...deliveriesKey(orgId, webhookId), "one", deliveryId] as const,
    queryFn: async () => unwrap(await api.api.v1.webhooks({ id: webhookId }).deliveries({ deliveryId }).get()),
    retry: retryServerFailures,
    refetchInterval: (query) => (query.state.data?.status === "pending" ? DELIVERY_POLL_MS : false),
  });
}

/** An endpoint's delivery log a page at a time, newest first. */
export function deliveryListQueryOptions(orgId: string, webhookId: string, filters: DeliveryFilters = {}) {
  return infiniteQueryOptions({
    queryKey: [...deliveriesKey(orgId, webhookId), "pages", filters] as const,
    queryFn: async ({ pageParam }) =>
      unwrap(
        await api.api.v1.webhooks({ id: webhookId }).deliveries.get({
          query: { ...filters, limit: DELIVERY_PAGE, ...(pageParam === null ? {} : { cursor: pageParam }) },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
    refetchInterval: DELIVERY_POLL_MS,
  });
}

/** The delivery log of one endpoint, whatever its length: refreshing this key refreshes them all. */
function deliveriesKey(orgId: string, webhookId: string) {
  return [...queryKeys.developers(orgId), "webhooks", webhookId, "deliveries"] as const;
}
