import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** How many deliveries the log shows at first, and the most the API returns at once. */
export const DELIVERY_PAGE = 50;
export const DELIVERY_MAX = 100;

type WebhookItem = ReturnType<(typeof api.api.v1)["webhooks"]>;

/** One row of an endpoint's delivery log. */
export type WebhookDelivery = Treaty.Data<WebhookItem["deliveries"]["get"]>["deliveries"][number];

/** What narrows a delivery log; an unset field means everything. */
export interface DeliveryFilters {
  eventType?: string;
  status?: WebhookDelivery["status"];
}

export function webhooksQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.developers(orgId), "webhooks"] as const,
    queryFn: async () => unwrap(await api.api.v1.webhooks.get()).webhooks,
  });
}

/** The delivery log of one endpoint, whatever its length: refreshing this key refreshes them all. */
export function deliveriesKey(orgId: string, webhookId: string) {
  return [...queryKeys.developers(orgId), "webhooks", webhookId, "deliveries"] as const;
}

export function deliveriesQueryOptions(
  orgId: string,
  webhookId: string,
  limit: number = DELIVERY_PAGE,
  filters: DeliveryFilters = {},
) {
  return queryOptions({
    queryKey: [...deliveriesKey(orgId, webhookId), limit, filters] as const,
    queryFn: async () =>
      unwrap(await api.api.v1.webhooks({ id: webhookId }).deliveries.get({ query: { limit, ...filters } })),
    // Asking for more, or filtering, keeps the rows on screen until the new log arrives.
    placeholderData: keepPreviousData,
    // Deliveries retry in the background; keep the log and its detail moving while open.
    refetchInterval: 10_000,
  });
}
