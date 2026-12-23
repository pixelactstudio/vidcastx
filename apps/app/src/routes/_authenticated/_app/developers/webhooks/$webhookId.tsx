import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { WebhookPage } from "#app/features/developers";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/developers/webhooks/$webhookId")({
  validateSearch: z.object({
    status: z.enum(["pending", "succeeded", "failed"]).optional().catch(undefined),
    event: z.string().max(100).optional().catch(undefined),
  }),
  head: () => pageHead("Webhook"),
  component: WebhookRoute,
});

function WebhookRoute() {
  const { webhookId } = Route.useParams();
  const { status, event } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <WebhookPage
      webhookId={webhookId}
      filters={{ status, eventType: event }}
      onFiltersChange={(filters) => {
        void navigate({ search: { status: filters.status, event: filters.eventType }, replace: true });
      }}
    />
  );
}
