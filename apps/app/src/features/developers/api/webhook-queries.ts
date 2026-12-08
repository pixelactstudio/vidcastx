import type { Treaty } from "@elysiajs/eden";
import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

const DELIVERY_LIMIT = 50;

type WebhookItem = ReturnType<(typeof api.api.v1)["webhooks"]>;

/** One row of an endpoint's delivery log. */
export type WebhookDelivery = Treaty.Data<WebhookItem["deliveries"]["get"]>["deliveries"][number];

export function webhooksQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.developers(orgId), "webhooks"] as const,
    queryFn: async () => unwrap(await api.api.v1.webhooks.get()).webhooks,
  });
}

export function deliveriesQueryOptions(orgId: string, webhookId: string) {
  return queryOptions({
    queryKey: [...queryKeys.developers(orgId), "webhooks", webhookId, "deliveries"] as const,
    queryFn: async () =>
      unwrap(await api.api.v1.webhooks({ id: webhookId }).deliveries.get({ query: { limit: DELIVERY_LIMIT } }))
        .deliveries,
    // Deliveries retry in the background; keep the log moving while it is open.
    refetchInterval: 10_000,
  });
}
