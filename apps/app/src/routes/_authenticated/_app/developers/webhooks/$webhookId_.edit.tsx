import { createFileRoute } from "@tanstack/react-router";

import { EditWebhookPage } from "#app/features/developers";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/developers/webhooks/$webhookId_/edit")({
  head: () => pageHead("Edit webhook"),
  component: EditWebhookRoute,
});

function EditWebhookRoute() {
  const { webhookId } = Route.useParams();
  return <EditWebhookPage webhookId={webhookId} />;
}
