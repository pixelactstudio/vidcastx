import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Send } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { WebhookDelivery } from "#app/features/developers/api/webhook-queries";
import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import { ErrorState } from "#app/components/error-state";
import { Spinner } from "#app/components/spinner";
import { useSendTestEvent } from "#app/features/developers/api/webhook-mutations";
import { deliveriesQueryOptions } from "#app/features/developers/api/webhook-queries";
import { DELIVERY_STATUS_LABELS, deliveryBadgeVariant } from "#app/features/developers/utils/delivery-status";
import { useActiveOrg } from "#app/features/organizations";

function formatWhen(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

function DeliveryRows({ deliveries }: { deliveries: WebhookDelivery[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Event</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Attempts</TableHead>
          <TableHead>Response</TableHead>
          <TableHead>When</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {deliveries.map((delivery) => (
          <TableRow key={delivery.id}>
            <TableCell className="font-mono text-xs">{delivery.eventType}</TableCell>
            <TableCell>
              <Badge variant={deliveryBadgeVariant(delivery.status)}>{DELIVERY_STATUS_LABELS[delivery.status]}</Badge>
            </TableCell>
            <TableCell className="tabular-nums">{delivery.attemptCount}</TableCell>
            <TableCell className="text-xs">
              {delivery.lastResponseCode === null ? "—" : String(delivery.lastResponseCode)}
              {delivery.lastError ? <p className="text-destructive">{delivery.lastError}</p> : null}
            </TableCell>
            <TableCell className="text-xs">{formatWhen(delivery.createdAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function DeliveryLog({ webhookId }: { webhookId: string }) {
  const { id: orgId } = useActiveOrg();
  const deliveries = useQuery(deliveriesQueryOptions(orgId, webhookId));
  const sendTest = useSendTestEvent(webhookId);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={sendTest.isPending}
          onClick={() => {
            sendTest.mutate();
          }}
        >
          {sendTest.isPending ? <Spinner /> : <Send />}
          Send test event
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={deliveries.isFetching}
          onClick={() => {
            void deliveries.refetch();
          }}
        >
          <RefreshCw />
          Refresh
        </Button>
      </div>
      {deliveries.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {deliveries.isError ? (
        <ErrorState
          title="Could not load the deliveries"
          error={deliveries.error}
          onRetry={() => {
            void deliveries.refetch();
          }}
        />
      ) : null}
      {deliveries.data?.length === 0 ? (
        <p className="text-muted-foreground text-xs">
          Nothing has been sent to this endpoint yet. Send a test event to see how it responds.
        </p>
      ) : null}
      {deliveries.data && deliveries.data.length > 0 ? <DeliveryRows deliveries={deliveries.data} /> : null}
    </div>
  );
}

interface WebhookDeliveriesDialogProps {
  endpoint: WebhookEndpoint | null;
  onClose: () => void;
}

/** The delivery log of one endpoint, newest first. */
export function WebhookDeliveriesDialog({ endpoint, onClose }: WebhookDeliveriesDialogProps) {
  return (
    <Dialog
      open={endpoint !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Deliveries</DialogTitle>
          <DialogDescription>{endpoint?.url}</DialogDescription>
        </DialogHeader>
        {endpoint ? <DeliveryLog webhookId={endpoint.id} /> : null}
      </DialogContent>
    </Dialog>
  );
}
