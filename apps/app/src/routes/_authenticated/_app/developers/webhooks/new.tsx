import { createFileRoute } from "@tanstack/react-router";

import { NewWebhookPage } from "#app/features/developers";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/developers/webhooks/new")({
  head: () => pageHead("Add a webhook"),
  component: NewWebhookPage,
});
