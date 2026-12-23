import { createFileRoute } from "@tanstack/react-router";

import { DeliveryPage } from "#app/features/developers";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/developers/webhooks/$webhookId_/deliveries/$deliveryId")({
  head: () => pageHead("Delivery"),
  component: DeliveryRoute,
});

function DeliveryRoute() {
  const { webhookId, deliveryId } = Route.useParams();
  return <DeliveryPage webhookId={webhookId} deliveryId={deliveryId} />;
}
