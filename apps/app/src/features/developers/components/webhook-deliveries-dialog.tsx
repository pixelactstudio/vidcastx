import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, ChevronRight, RefreshCw, RotateCcw, Send } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import type { WebhookDelivery } from "#app/features/developers/api/webhook-queries";
import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import { DialogIconHeader } from "#app/components/dialog-parts";
import { CopyButton } from "#app/components/copy-button";
import { ErrorState } from "#app/components/error-state";
import { Spinner } from "#app/components/spinner";
import { useRedeliver, useSendTestEvent } from "#app/features/developers/api/webhook-mutations";
import { DELIVERY_MAX, DELIVERY_PAGE, deliveriesQueryOptions } from "#app/features/developers/api/webhook-queries";
import { DELIVERY_STATUS_LABELS, deliveryBadgeVariant } from "#app/features/developers/utils/delivery-status";
import { useActiveOrg } from "#app/features/organizations";

function formatWhen(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

/** What one delivery sent: its event ID, when it landed or retries, the exact JSON body and the receiver's answer. */
function DeliveryDetails({ webhookId, delivery }: { webhookId: string; delivery: WebhookDelivery }) {
  const payload = JSON.stringify(delivery.payload, null, 2);
  const redeliver = useRedeliver(webhookId);
  return (
    <div className="flex flex-col gap-3 py-1">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Event ID</dt>
        <dd className="font-mono">{delivery.eventId}</dd>
        <dt className="text-muted-foreground">Delivered</dt>
        <dd>{delivery.deliveredAt ? formatWhen(delivery.deliveredAt) : "Not yet"}</dd>
        {delivery.nextAttemptAt ? (
          <>
            <dt className="text-muted-foreground">Next attempt</dt>
            <dd>{formatWhen(delivery.nextAttemptAt)}</dd>
          </>
        ) : null}
      </dl>
      {delivery.status === "pending" ? null : (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={redeliver.isPending}
          onClick={() => {
            redeliver.mutate(delivery.id);
          }}
        >
          {redeliver.isPending ? <Spinner /> : <RotateCcw />}
          Resend
        </Button>
      )}
      {delivery.lastResponseBody ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">Response body</p>
          <pre className="bg-background max-h-32 overflow-auto border p-3 font-mono text-xs break-all whitespace-pre-wrap rounded-lg">
            {delivery.lastResponseBody}
          </pre>
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">Payload</p>
          <CopyButton value={payload} label="Copy payload" />
        </div>
        <pre className="bg-background max-h-64 overflow-auto border p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap rounded-lg">
          {payload}
        </pre>
      </div>
    </div>
  );
}

function DeliveryRow({ webhookId, delivery }: { webhookId: string; delivery: WebhookDelivery }) {
  const [open, setOpen] = useState(false);
  const detailsId = `delivery-${delivery.id}`;

  return (
    <>
      <TableRow data-state={open ? "selected" : undefined}>
        <TableCell className="w-8 pr-0">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-expanded={open}
            aria-controls={open ? detailsId : undefined}
            aria-label={open ? "Hide details" : "Show details"}
            onClick={() => {
              setOpen((current) => !current);
            }}
          >
            <ChevronRight className={cn("transition-transform", open && "rotate-90")} />
          </Button>
        </TableCell>
        <TableCell className="font-mono text-sm">{delivery.eventType}</TableCell>
        <TableCell>
          <Badge variant={deliveryBadgeVariant(delivery.status)}>{DELIVERY_STATUS_LABELS[delivery.status]}</Badge>
        </TableCell>
        <TableCell className="tabular-nums">{delivery.attemptCount}</TableCell>
        <TableCell className="text-sm">
          {delivery.lastResponseCode === null ? "—" : String(delivery.lastResponseCode)}
          {delivery.lastError ? <p className="text-destructive">{delivery.lastError}</p> : null}
        </TableCell>
        <TableCell className="text-muted-foreground text-sm">{formatWhen(delivery.createdAt)}</TableCell>
      </TableRow>
      {open ? (
        <TableRow id={detailsId} className="hover:bg-transparent">
          <TableCell colSpan={6} className="bg-secondary whitespace-normal">
            <DeliveryDetails webhookId={webhookId} delivery={delivery} />
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function DeliveryTable({ webhookId, deliveries }: { webhookId: string; deliveries: WebhookDelivery[] }) {
  return (
    <div className="max-h-[60vh] overflow-y-auto border rounded-lg">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead className="w-8">
              <span className="sr-only">Details</span>
            </TableHead>
            <TableHead>Event</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Attempts</TableHead>
            <TableHead>Response</TableHead>
            <TableHead>When</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deliveries.map((delivery) => (
            <DeliveryRow key={delivery.id} webhookId={webhookId} delivery={delivery} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function DeliveryLog({ webhookId }: { webhookId: string }) {
  const { id: orgId } = useActiveOrg();
  const [limit, setLimit] = useState(DELIVERY_PAGE);
  const deliveries = useQuery(deliveriesQueryOptions(orgId, webhookId, limit));
  const sendTest = useSendTestEvent(webhookId);
  // A full page means the log may go further back than what is shown.
  const full = deliveries.data?.length === limit;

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
        <p className="text-muted-foreground text-sm">
          Nothing has been sent to this endpoint yet. Send a test event to see how it responds.
        </p>
      ) : null}
      {deliveries.data && deliveries.data.length > 0 ? (
        <DeliveryTable webhookId={webhookId} deliveries={deliveries.data} />
      ) : null}
      {full && limit < DELIVERY_MAX ? (
        <Button
          variant="outline"
          size="sm"
          className="self-center"
          disabled={deliveries.isFetching}
          onClick={() => {
            setLimit(DELIVERY_MAX);
          }}
        >
          {deliveries.isFetching ? <Spinner /> : null}
          Show older deliveries
        </Button>
      ) : null}
      {full && limit >= DELIVERY_MAX ? (
        <p className="text-muted-foreground text-center text-sm">Showing the latest {DELIVERY_MAX} deliveries.</p>
      ) : null}
    </div>
  );
}

interface WebhookDeliveriesDialogProps {
  endpoint: WebhookEndpoint | null;
  onClose: () => void;
}

/** The delivery log of one endpoint, newest first, with what each delivery sent. */
export function WebhookDeliveriesDialog({ endpoint, onClose }: WebhookDeliveriesDialogProps) {
  return (
    <Dialog
      open={endpoint !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogIconHeader icon={History}>
          <DialogTitle>Deliveries</DialogTitle>
          <DialogDescription>{endpoint?.url}</DialogDescription>
        </DialogIconHeader>
        {endpoint ? <DeliveryLog webhookId={endpoint.id} /> : null}
      </DialogContent>
    </Dialog>
  );
}
