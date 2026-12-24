import { createFileRoute } from "@tanstack/react-router";

import { WebhooksPage } from "#app/features/developers";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/developers/webhooks/")({
  head: () => pageHead("Webhooks"),
  component: WebhooksPage,
});
