import { createFileRoute } from "@tanstack/react-router";

import { WebhooksPage } from "#app/features/developers";

export const Route = createFileRoute("/_authenticated/_app/developers/webhooks/")({
  head: () => ({ meta: [{ title: "Webhooks · Vidcastx" }] }),
  component: WebhooksPage,
});
