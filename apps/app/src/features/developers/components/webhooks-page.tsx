import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ClockRefresh, Code02, Edit01, Plus, RefreshCcw01, Send01, Trash01 } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@vidcastx/ui/components/dropdown-menu";

import type { Column } from "#app/components/data-table";
import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { PageHeader } from "#app/components/page-header";
import { StatusBadge } from "#app/components/status-badge";
import { useSendTestEvent } from "#app/features/developers/api/webhook-mutations";
import { webhooksQueryOptions } from "#app/features/developers/api/webhook-queries";
import { ApiReferenceLink } from "#app/features/developers/components/api-reference-link";
import { ManagersOnly } from "#app/features/developers/components/developer-page";
import { RowMenu } from "#app/features/developers/components/row-menu";
import { DeleteWebhookDialog, RotateSecretDialog } from "#app/features/developers/components/webhook-dialogs";
import { displayUrl, endpointStatus } from "#app/features/developers/utils/endpoint";
import { useActiveOrg } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";
import { formatDay } from "#app/lib/format";

interface RowActions {
  onRotate: (endpoint: WebhookEndpoint) => void;
  onDelete: (endpoint: WebhookEndpoint) => void;
}

function EndpointMenu({ endpoint, onRotate, onDelete }: { endpoint: WebhookEndpoint } & RowActions) {
  const sendTest = useSendTestEvent(endpoint.id);
  const params = { webhookId: endpoint.id };
  return (
    <RowMenu label={`Actions for ${endpoint.url}`} heading={displayUrl(endpoint.url)} detail={endpoint.description}>
      <DropdownMenuItem render={<Link to="/developers/webhooks/$webhookId" params={params} />}>
        <ClockRefresh />
        View deliveries
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={!endpoint.enabled}
        onClick={() => {
          sendTest.mutate();
        }}
      >
        <Send01 />
        Send test event
      </DropdownMenuItem>
      <DropdownMenuItem render={<Link to="/developers/webhooks/$webhookId/edit" params={params} />}>
        <Edit01 />
        Edit
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => {
          onRotate(endpoint);
        }}
      >
        <RefreshCcw01 />
        Rotate secret
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        variant="destructive"
        onClick={() => {
          onDelete(endpoint);
        }}
      >
        <Trash01 />
        Delete
      </DropdownMenuItem>
    </RowMenu>
  );
}

/** Healthy is plain text; an endpoint that needs a look has a badge and says since when. */
function EndpointState({ endpoint }: { endpoint: WebhookEndpoint }) {
  const status = endpointStatus(endpoint);
  const since = status === "Failing" && endpoint.failingSince ? formatDay(endpoint.failingSince) : null;
  // "Turned off after 5 days of failing deliveries", beside a badge that says it is off.
  const reason = endpoint.disabledReason?.replace(/^Turned off a/, "A");
  return (
    <div className="flex flex-col items-start gap-0.5">
      <StatusBadge status={status} quiet />
      {since ? <span className="text-muted-foreground">Since {since}</span> : null}
      {reason ? <span className="text-muted-foreground">{reason}</span> : null}
    </div>
  );
}

function EventFilters({ filters }: { filters: string[] }) {
  const [first, ...rest] = filters;
  if (first === undefined) return "All events";
  return (
    <div className="flex flex-col">
      <code className="truncate font-mono text-xs">{first}</code>
      {rest.length > 0 ? <span>and {rest.length} more</span> : null}
    </div>
  );
}

function endpointColumns(actions: RowActions): readonly Column<WebhookEndpoint>[] {
  return [
    {
      key: "endpoint",
      header: "Endpoint",
      className: "max-w-0 whitespace-normal",
      cell: (endpoint) => (
        <div className="flex min-w-0 flex-col">
          <Link
            to="/developers/webhooks/$webhookId"
            params={{ webhookId: endpoint.id }}
            title={endpoint.url}
            className="text-foreground truncate font-medium hover:underline"
          >
            {endpoint.url}
          </Link>
          {endpoint.description ? <span className="text-muted-foreground truncate">{endpoint.description}</span> : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      className: "w-64 whitespace-normal max-xl:w-40",
      cell: (endpoint) => <EndpointState endpoint={endpoint} />,
    },
    {
      key: "events",
      header: "Events",
      className: "w-52 max-w-52 max-xl:hidden",
      cell: (endpoint) => <EventFilters filters={endpoint.events} />,
    },
    {
      key: "created",
      header: "Created",
      className: "w-32",
      cell: (endpoint) => formatDay(endpoint.createdAt),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-12 text-right",
      cell: (endpoint) => <EndpointMenu endpoint={endpoint} {...actions} />,
    },
  ];
}

function EndpointListRow({ endpoint, ...actions }: { endpoint: WebhookEndpoint } & RowActions) {
  const status = endpointStatus(endpoint);
  const count = endpoint.events.length;
  const events = count === 0 ? "All events" : `${String(count)} ${count === 1 ? "event" : "events"}`;
  return (
    <ListRow
      title={
        <Link to="/developers/webhooks/$webhookId" params={{ webhookId: endpoint.id }}>
          {displayUrl(endpoint.url)}
        </Link>
      }
      description={endpoint.description ? `${endpoint.description} · ${events}` : events}
      end={
        <>
          {status === "Enabled" ? null : <StatusBadge status={status} />}
          <EndpointMenu endpoint={endpoint} {...actions} />
        </>
      }
    />
  );
}

function AddWebhookLink({ icon = false }: { icon?: boolean }) {
  return (
    <Link to="/developers/webhooks/new" className={buttonVariants()}>
      {icon ? <Plus /> : null}
      Add webhook
    </Link>
  );
}

/** `WEBHOOKS_ENABLED=false`: nothing broke, the server simply has none. */
export function WebhooksOff() {
  return (
    <EmptyState
      icon={Code02}
      title="Webhooks are turned off on this server"
      description="The person who runs the server can turn them on."
    />
  );
}

export function webhooksTurnedOff(error: unknown): boolean {
  return error instanceof ApiError && error.code === "feature_off";
}

function WebhooksContent() {
  const { id: orgId } = useActiveOrg();
  const webhooks = useQuery(webhooksQueryOptions(orgId));
  const [rotating, setRotating] = useState<WebhookEndpoint | null>(null);
  const [deleting, setDeleting] = useState<WebhookEndpoint | null>(null);
  const actions = { onRotate: setRotating, onDelete: setDeleting };
  const off = webhooksTurnedOff(webhooks.error);
  const empty = webhooks.data?.length === 0;

  return (
    <>
      <PageHeader
        title="Webhooks"
        description="Get a signed POST to your server when videos are ready, fail or change."
        beside
        actions={
          off ? null : (
            <>
              <ApiReferenceLink variant={empty ? "outline" : "ghost"} />
              {/* With no endpoint yet, the empty state carries the button. */}
              {empty ? null : <AddWebhookLink icon />}
            </>
          )
        }
      />

      {off ? (
        <WebhooksOff />
      ) : webhooks.isError ? (
        <ErrorState
          title="Could not load the webhooks"
          error={webhooks.error}
          note="Events are still sent."
          onRetry={() => {
            void webhooks.refetch();
          }}
        />
      ) : empty ? (
        <EmptyState
          icon={Code02}
          title="No webhooks yet"
          description="Add an endpoint to be told when a video is ready."
        >
          <AddWebhookLink />
        </EmptyState>
      ) : (
        <DataTable
          label="Webhooks"
          columns={endpointColumns(actions)}
          rows={webhooks.data ?? []}
          rowKey={(endpoint) => endpoint.id}
          loading={webhooks.isPending ? 5 : undefined}
          phone={(endpoint) => <EndpointListRow key={endpoint.id} endpoint={endpoint} {...actions} />}
        />
      )}

      <RotateSecretDialog
        endpoint={rotating}
        onClose={() => {
          setRotating(null);
        }}
      />
      <DeleteWebhookDialog
        endpoint={deleting}
        onClose={() => {
          setDeleting(null);
        }}
      />
    </>
  );
}

export function WebhooksPage() {
  return (
    <ManagersOnly title="Webhooks" what="webhooks">
      <WebhooksContent />
    </ManagersOnly>
  );
}
