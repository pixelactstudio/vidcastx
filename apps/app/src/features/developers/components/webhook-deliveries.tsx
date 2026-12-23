import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FilterLines, RefreshCw01, SearchLg, Send01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItemText,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { LoadMore } from "@vidcastx/ui/components/pagination";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { Column } from "#app/components/data-table";
import type { DeliveryFilters, WebhookDelivery, WebhookDetail } from "#app/features/developers/api/webhook-queries";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { FilterMenu } from "#app/components/toolbar";
import { useSendTestEvent } from "#app/features/developers/api/webhook-mutations";
import { deliveryListQueryOptions } from "#app/features/developers/api/webhook-queries";
import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";
import {
  attemptNote,
  attemptsLabel,
  DELIVERY_STATUS_NAMES,
  responseLabel,
  subjectName,
} from "#app/features/developers/utils/delivery";
import { useActiveOrg } from "#app/features/organizations";
import { formatWhen } from "#app/lib/format";

const STATUS_OPTIONS = [
  { value: "pending", label: DELIVERY_STATUS_NAMES.pending, description: "Not delivered yet, tried again" },
  { value: "succeeded", label: DELIVERY_STATUS_NAMES.succeeded },
  { value: "failed", label: DELIVERY_STATUS_NAMES.failed, description: "Gave up. You can resend it." },
] as const;

const EVENT_OPTIONS = [...WEBHOOK_EVENT_TYPES, "webhook.test"].map((type) => ({ value: type, label: type }));

interface FilterProps {
  filters: DeliveryFilters;
  onChange: (filters: DeliveryFilters) => void;
}

interface RadioFilterProps<T extends string> {
  label: string;
  anyLabel: string;
  value: T | undefined;
  options: readonly { value: T; label: string; description?: string }[];
  onValueChange: (value: T | undefined) => void;
}

function RadioFilter<T extends string>({ label, anyLabel, value, options, onValueChange }: RadioFilterProps<T>) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={value ?? ""}
        onValueChange={(next: unknown) => {
          onValueChange(options.find((option) => option.value === next)?.value);
        }}
      >
        <DropdownMenuRadioItem value="" closeOnClick={false}>
          {anyLabel}
        </DropdownMenuRadioItem>
        {options.map((option) => (
          <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick={false}>
            {option.description ? (
              <DropdownMenuItemText title={option.label} description={option.description} />
            ) : (
              option.label
            )}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

/** Both filters as menus of their own; on a phone one button opens both. */
function DeliveryFilterMenus({ filters, onChange }: FilterProps) {
  const status = {
    label: "Status",
    anyLabel: "All statuses",
    value: filters.status,
    options: STATUS_OPTIONS,
    onValueChange: (value: DeliveryFilters["status"]) => {
      onChange({ ...filters, status: value });
    },
  };
  const event = {
    label: "Event",
    anyLabel: "All events",
    value: filters.eventType,
    options: EVENT_OPTIONS,
    onValueChange: (value: string | undefined) => {
      onChange({ ...filters, eventType: value });
    },
  };
  return (
    <>
      <div className="flex items-center gap-1 max-md:hidden">
        <FilterMenu {...status} chosenText={filters.status && `Status: ${DELIVERY_STATUS_NAMES[filters.status]}`} />
        <FilterMenu {...event} />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="icon" className="md:hidden" aria-label="Filter deliveries" />}
        >
          <FilterLines />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <RadioFilter {...status} />
          <DropdownMenuSeparator />
          <RadioFilter {...event} />
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function deliveryColumns(webhookId: string, maxAttempts: number): readonly Column<WebhookDelivery>[] {
  return [
    {
      key: "event",
      header: "Event",
      className: "max-w-0 whitespace-normal",
      cell: (delivery) => (
        <Link
          to="/developers/webhooks/$webhookId/deliveries/$deliveryId"
          params={{ webhookId, deliveryId: delivery.id }}
          className="focus-visible:ring-ring group flex min-w-0 flex-col rounded-xs outline-none focus-visible:ring-2"
        >
          <code className="text-foreground truncate font-mono text-xs group-hover:underline">{delivery.eventType}</code>
          <span className="text-secondary-foreground truncate">{subjectName(delivery)}</span>
        </Link>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-32",
      cell: (delivery) => <StatusBadge status={DELIVERY_STATUS_NAMES[delivery.status]} quiet />,
    },
    {
      key: "response",
      header: "Response",
      className: "w-44",
      cell: (delivery) => {
        const note = attemptNote(delivery, maxAttempts);
        return (
          <div className="flex flex-col">
            <span>{responseLabel(delivery)}</span>
            {note ? <span className="text-muted-foreground">{note}</span> : null}
          </div>
        );
      },
    },
    {
      key: "attempts",
      header: "Attempts",
      className: "w-22",
      cell: (delivery) => attemptsLabel(delivery, maxAttempts),
    },
    { key: "created", header: "Created", className: "w-32", cell: (delivery) => formatWhen(delivery.createdAt) },
  ];
}

function DeliveryListRow({
  webhookId,
  delivery,
  maxAttempts,
}: {
  webhookId: string;
  delivery: WebhookDelivery;
  maxAttempts: number;
}) {
  const next = delivery.status === "pending" ? attemptNote(delivery, maxAttempts) : undefined;
  return (
    <ListRow
      className="relative"
      title={
        <Link
          to="/developers/webhooks/$webhookId/deliveries/$deliveryId"
          params={{ webhookId, deliveryId: delivery.id }}
          className="after:absolute after:inset-0"
        >
          {delivery.eventType}
        </Link>
      }
      description={[next ?? formatWhen(delivery.createdAt), subjectName(delivery)].filter(Boolean).join(" · ")}
      end={delivery.status === "succeeded" ? null : <StatusBadge status={DELIVERY_STATUS_NAMES[delivery.status]} />}
    />
  );
}

/** What stands where the log has no row: for a chosen filter, or for none. */
function NoDeliveries({ endpoint, filters, onChange }: { endpoint: WebhookDetail } & FilterProps) {
  const allArrived = filters.status === "failed" && filters.eventType === undefined && endpoint.retrying === 0;
  return (
    <EmptyState
      icon={SearchLg}
      title={allArrived ? "No failed deliveries" : "No matching deliveries"}
      description={allArrived ? "Every delivery to this endpoint arrived." : "No delivery fits these filters."}
    >
      <Button
        variant="outline"
        onClick={() => {
          onChange({});
        }}
      >
        Clear filters
      </Button>
    </EmptyState>
  );
}

/** One endpoint's delivery log, newest first, a page at a time. */
export function WebhookDeliveries({ endpoint, filters, onChange }: { endpoint: WebhookDetail } & FilterProps) {
  const { id: orgId } = useActiveOrg();
  const log = useInfiniteQuery(deliveryListQueryOptions(orgId, endpoint.id, filters));
  const sendTest = useSendTestEvent(endpoint.id);
  const deliveries = log.data?.pages.flatMap((page) => page.deliveries) ?? [];
  const maxAttempts = endpoint.maxAttempts;
  const filtered = filters.status !== undefined || filters.eventType !== undefined;
  const none = log.data !== undefined && deliveries.length === 0;
  // Nothing was ever sent: there is nothing to filter or read again.
  const untouched = none && !filtered;

  function body() {
    if (log.isLoadingError) {
      return (
        <ErrorState
          title="Could not load the deliveries"
          error={log.error}
          note="Events are still sent."
          onRetry={() => {
            void log.refetch();
          }}
        />
      );
    }
    if (untouched) {
      return (
        <EmptyState
          icon={Send01}
          title="Nothing sent yet"
          description="Send a test event to see how this endpoint responds."
        >
          <Button
            disabled={!endpoint.enabled || sendTest.isPending}
            onClick={() => {
              sendTest.mutate();
            }}
          >
            {sendTest.isPending ? <Spinner /> : null}
            Send test event
          </Button>
        </EmptyState>
      );
    }
    if (none) return <NoDeliveries endpoint={endpoint} filters={filters} onChange={onChange} />;
    return (
      <>
        <DataTable
          label="Deliveries"
          columns={deliveryColumns(endpoint.id, maxAttempts)}
          rows={deliveries}
          rowKey={(delivery) => delivery.id}
          loading={log.isPending ? 8 : undefined}
          phone={(delivery) => (
            <DeliveryListRow key={delivery.id} webhookId={endpoint.id} delivery={delivery} maxAttempts={maxAttempts} />
          )}
        />
        {log.hasNextPage ? (
          <LoadMore
            summary={`Showing the latest ${String(deliveries.length)} deliveries`}
            pending={log.isFetchingNextPage}
            onLoadMore={() => {
              void log.fetchNextPage();
            }}
          />
        ) : null}
      </>
    );
  }

  return (
    <Section
      title="Deliveries"
      actions={
        untouched ? null : (
          <>
            <DeliveryFilterMenus filters={filters} onChange={onChange} />
            <Button
              variant="outline"
              size="icon"
              aria-label="Refresh"
              onClick={() => {
                void log.refetch();
              }}
            >
              <RefreshCw01 />
            </Button>
          </>
        )
      }
    >
      {body()}
    </Section>
  );
}
