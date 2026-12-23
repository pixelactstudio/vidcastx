import { createFileRoute } from "@tanstack/react-router";

import { EditWebhookPage } from "#app/features/developers";

export const Route = createFileRoute("/_authenticated/_app/developers/webhooks/$webhookId_/edit")({
  head: () => ({ meta: [{ title: "Edit webhook · Vidcastx" }] }),
  component: EditWebhookRoute,
});

function EditWebhookRoute() {
  const { webhookId } = Route.useParams();
  return <EditWebhookPage webhookId={webhookId} />;
}
