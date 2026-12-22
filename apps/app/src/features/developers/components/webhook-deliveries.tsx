import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw01, Send01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import type { DeliveryFilters, WebhookDelivery } from "#app/features/developers/api/webhook-queries";
import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import { ErrorState } from "#app/components/error-state";
import { useSendTestEvent } from "#app/features/developers/api/webhook-mutations";
import { DELIVERY_MAX, DELIVERY_PAGE, deliveriesQueryOptions } from "#app/features/developers/api/webhook-queries";
import { DeliveryDetails } from "#app/features/developers/components/delivery-details";
import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";
import { DELIVERY_STATUS_LABELS, deliveryBadge } from "#app/features/developers/utils/delivery-status";
import { formatDeliveryTime } from "#app/features/developers/utils/delivery-time";
import { useActiveOrg } from "#app/features/organizations";

const EVENT_OPTIONS = [...WEBHOOK_EVENT_TYPES, "webhook.test"];
const STATUSES = ["pending", "succeeded", "failed"] as const;

interface DeliveryTableProps {
  deliveries: WebhookDelivery[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}

function DeliveryTable({ deliveries, selectedId, onSelect }: DeliveryTableProps) {
  return (
    <div className="bg-card max-h-[32rem] overflow-y-auto rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Event</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Attempts</TableHead>
            <TableHead>Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deliveries.map((delivery) => {
            const badge = deliveryBadge(delivery);
            const selected = delivery.id === selectedId;
            return (
              <TableRow
                key={delivery.id}
                data-state={selected ? "selected" : undefined}
                className={cn("cursor-pointer", selected && "data-[state=selected]:bg-brand-subtle")}
                onClick={() => {
                  onSelect(delivery.id);
                }}
              >
                <TableCell>
                  <button type="button" aria-pressed={selected} className="flex flex-col text-left">
                    <span className="font-mono text-sm font-medium">{delivery.eventType}</span>
                    <span className="text-muted-foreground font-mono text-xs">{delivery.eventId}</span>
                  </button>
                </TableCell>
                <TableCell>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </TableCell>
                <TableCell className="tabular-nums">{delivery.attemptCount}</TableCell>
                <TableCell className="text-muted-foreground tabular-nums">
                  {formatDeliveryTime(delivery.createdAt)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** One endpoint's delivery log, newest first, beside what the chosen delivery sent. */
export function WebhookDeliveries({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { id: orgId } = useActiveOrg();
  const [limit, setLimit] = useState(DELIVERY_PAGE);
  const [filters, setFilters] = useState<DeliveryFilters>({});
  const [chosenId, setChosenId] = useState<string | null>(null);
  const log = useQuery(deliveriesQueryOptions(orgId, endpoint.id, limit, filters));
  const sendTest = useSendTestEvent(endpoint.id);
  const deliveries = log.data?.deliveries ?? [];
  const chosen = deliveries.find((delivery) => delivery.id === chosenId) ?? deliveries[0];
  const filtered = filters.eventType !== undefined || filters.status !== undefined;
  // A full page means the log may go further back than what is shown.
  const full = deliveries.length === limit;

  return (
    <section aria-label="Deliveries" className="grid items-start gap-6 xl:grid-cols-5">
      <div className="flex min-w-0 flex-col gap-3 xl:col-span-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <h2 className="text-lg font-semibold">Deliveries</h2>
            <p className="text-muted-foreground truncate text-sm">{endpoint.description ?? endpoint.url}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect
              aria-label="Event"
              value={filters.eventType ?? "all"}
              onChange={(event) => {
                const eventType = EVENT_OPTIONS.find((type) => type === event.target.value);
                setFilters((current) => ({ ...current, eventType }));
              }}
            >
              <NativeSelectOption value="all">All events</NativeSelectOption>
              {EVENT_OPTIONS.map((type) => (
                <NativeSelectOption key={type} value={type}>
                  {type}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="Status"
              value={filters.status ?? "all"}
              onChange={(event) => {
                const status = STATUSES.find((value) => value === event.target.value);
                setFilters((current) => ({ ...current, status }));
              }}
            >
              <NativeSelectOption value="all">All statuses</NativeSelectOption>
              {STATUSES.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {DELIVERY_STATUS_LABELS[value]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={sendTest.isPending}
            onClick={() => {
              sendTest.mutate();
            }}
          >
            {sendTest.isPending ? <Spinner /> : <Send01 />}
            Send test event
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={log.isFetching}
            onClick={() => {
              void log.refetch();
            }}
          >
            <RefreshCw01 />
            Refresh
          </Button>
        </div>
        {log.isPending ? <Skeleton className="h-24 w-full" /> : null}
        {log.isError ? (
          <ErrorState
            title="Could not load the deliveries"
            error={log.error}
            onRetry={() => {
              void log.refetch();
            }}
          />
        ) : null}
        {log.data?.deliveries.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {filtered
              ? "No delivery matches these filters."
              : "Nothing has been sent to this endpoint yet. Send a test event to see how it responds."}
          </p>
        ) : null}
        {deliveries.length > 0 ? (
          <DeliveryTable deliveries={deliveries} selectedId={chosen?.id} onSelect={setChosenId} />
        ) : null}
        {full && limit < DELIVERY_MAX ? (
          <Button
            variant="outline"
            size="sm"
            className="self-center"
            disabled={log.isFetching}
            onClick={() => {
              setLimit(DELIVERY_MAX);
            }}
          >
            {log.isFetching ? <Spinner /> : null}
            Show older deliveries
          </Button>
        ) : null}
        {full && limit >= DELIVERY_MAX ? (
          <p className="text-muted-foreground text-center text-sm">Showing the latest {DELIVERY_MAX} deliveries.</p>
        ) : null}
      </div>
      {chosen && log.data ? (
        <div className="min-w-0 xl:col-span-2">
          <DeliveryDetails webhookId={endpoint.id} delivery={chosen} maxAttempts={log.data.maxAttempts} />
        </div>
      ) : null}
    </section>
  );
}
