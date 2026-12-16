import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, MoreHorizontal, Pencil, Plus, RotateCw, Trash2, Webhook } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent } from "@vidcastx/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import type { WebhookBody } from "#app/features/developers/utils/webhook-form";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import {
  useCreateWebhook,
  useDeleteWebhook,
  useRotateWebhookSecret,
  useUpdateWebhook,
} from "#app/features/developers/api/webhook-mutations";
import { webhooksQueryOptions } from "#app/features/developers/api/webhook-queries";
import { DocsNote } from "#app/features/developers/components/docs-note";
import { SecretDialog } from "#app/features/developers/components/secret-dialog";
import { WebhookDeliveriesDialog } from "#app/features/developers/components/webhook-deliveries-dialog";
import { WebhookFormDialog } from "#app/features/developers/components/webhook-form-dialog";
import { useActiveOrg } from "#app/features/organizations";
import { canManageDeveloperTools } from "#app/lib/permissions";

function EndpointCard({
  endpoint,
  onEdit,
  onDeliveries,
  onRotate,
  onDelete,
}: {
  endpoint: WebhookEndpoint;
  onEdit: () => void;
  onDeliveries: () => void;
  onRotate: () => void;
  onDelete: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3">
        <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center">
          <Webhook className="size-3.5" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="truncate font-mono text-xs font-medium" title={endpoint.url}>
            {endpoint.url}
          </p>
          {endpoint.description ? <p className="text-muted-foreground text-xs">{endpoint.description}</p> : null}
          {endpoint.disabledReason ? <p className="text-destructive text-xs">{endpoint.disabledReason}</p> : null}
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={endpoint.enabled ? "default" : "outline"}>
              {endpoint.enabled ? "Enabled" : "Disabled"}
            </Badge>
            {endpoint.enabled && endpoint.failingSince ? (
              <Badge variant="destructive">
                Failing since {new Date(endpoint.failingSince).toLocaleDateString("en-US", { dateStyle: "medium" })}
              </Badge>
            ) : null}
            {endpoint.events.length === 0 ? (
              <Badge variant="secondary">All events</Badge>
            ) : (
              endpoint.events.map((event) => (
                <Badge key={event} variant="secondary" className="font-mono">
                  {event}
                </Badge>
              ))
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="sm" onClick={onDeliveries}>
            <History />
            Deliveries
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" size="icon-sm" aria-label={`Actions for ${endpoint.url}`} />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem onClick={onEdit}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onRotate}>
                <RotateCw />
                Rotate secret
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardContent>
    </Card>
  );
}

interface SecretToShow {
  title: string;
  value: string;
}

function WebhooksContent() {
  const { id: orgId } = useActiveOrg();
  const webhooks = useQuery(webhooksQueryOptions(orgId));
  const create = useCreateWebhook();
  const remove = useDeleteWebhook();
  const rotate = useRotateWebhookSecret();

  const [form, setForm] = useState<{ endpoint: WebhookEndpoint | null } | null>(null);
  const [viewing, setViewing] = useState<WebhookEndpoint | null>(null);
  const [rotating, setRotating] = useState<WebhookEndpoint | null>(null);
  const [deleting, setDeleting] = useState<WebhookEndpoint | null>(null);
  const [secret, setSecret] = useState<SecretToShow | null>(null);

  return (
    <>
      <PageHeader
        title="Webhooks"
        description="Get a signed POST to your server when videos are ready, fail or change."
        actions={
          <Button
            onClick={() => {
              setForm({ endpoint: null });
            }}
          >
            <Plus />
            Add webhook
          </Button>
        }
      />
      <DocsNote />

      {webhooks.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {webhooks.isError ? (
        <ErrorState
          title="Could not load the webhooks"
          error={webhooks.error}
          onRetry={() => {
            void webhooks.refetch();
          }}
        />
      ) : null}
      {webhooks.data?.length === 0 ? (
        <EmptyState
          icon={Webhook}
          title="No webhooks yet"
          description="Add an endpoint to be told when a video is ready."
        />
      ) : null}
      <div className="flex flex-col gap-3">
        {webhooks.data?.map((endpoint) => (
          <EndpointCard
            key={endpoint.id}
            endpoint={endpoint}
            onEdit={() => {
              setForm({ endpoint });
            }}
            onDeliveries={() => {
              setViewing(endpoint);
            }}
            onRotate={() => {
              setRotating(endpoint);
            }}
            onDelete={() => {
              setDeleting(endpoint);
            }}
          />
        ))}
      </div>

      <WebhookFormHost
        form={form}
        onClose={() => {
          setForm(null);
        }}
        onCreate={async (body) => {
          const created = await create.mutateAsync(body);
          setSecret({ title: "Your signing secret", value: created.secret });
        }}
      />
      <WebhookDeliveriesDialog
        endpoint={viewing}
        onClose={() => {
          setViewing(null);
        }}
      />
      <SecretDialog
        secret={secret?.value ?? null}
        title={secret?.title ?? ""}
        description="Verify the signature of every delivery with this secret."
        onClose={() => {
          setSecret(null);
        }}
      />
      <ConfirmDialog
        open={rotating !== null}
        onOpenChange={(open) => {
          if (!open) setRotating(null);
        }}
        title="Rotate the signing secret?"
        description="The current secret stops verifying right away. Update your server with the new one."
        confirmLabel="Rotate secret"
        pending={rotate.isPending}
        onConfirm={() => {
          if (!rotating) return;
          rotate.mutate(rotating.id, {
            onSuccess: (result) => {
              setRotating(null);
              setSecret({ title: "Your new signing secret", value: result.secret });
            },
          });
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete this webhook?"
        description="Events stop being sent to it and its delivery log is removed."
        confirmLabel="Delete webhook"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null);
            },
          });
        }}
      />
    </>
  );
}

/** The add/edit dialog: edits go through the endpoint's own mutation, creates through the shared one. */
function WebhookFormHost({
  form,
  onClose,
  onCreate,
}: {
  form: { endpoint: WebhookEndpoint | null } | null;
  onClose: () => void;
  onCreate: (body: WebhookBody) => Promise<void>;
}) {
  const endpoint = form?.endpoint ?? null;
  const update = useUpdateWebhook(endpoint?.id ?? "");
  return (
    <WebhookFormDialog
      open={form !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      endpoint={endpoint}
      onSubmit={(body) => (endpoint ? update.mutateAsync(body) : onCreate(body))}
    />
  );
}

export function WebhooksPage() {
  const { role } = useActiveOrg();
  return (
    <div className="flex flex-col gap-4">
      {canManageDeveloperTools(role) ? (
        <WebhooksContent />
      ) : (
        <>
          <PageHeader title="Webhooks" />
          <RestrictedState what="webhooks" />
        </>
      )}
    </div>
  );
}
