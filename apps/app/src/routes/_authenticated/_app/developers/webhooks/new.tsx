import { createFileRoute } from "@tanstack/react-router";

import { NewWebhookPage } from "#app/features/developers";

export const Route = createFileRoute("/_authenticated/_app/developers/webhooks/new")({
  head: () => ({ meta: [{ title: "Add a webhook · Vidcastx" }] }),
  component: NewWebhookPage,
});
