import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Code02, Plus } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import type { WebhookBody } from "#app/features/developers/utils/webhook-form";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { SecretDialog } from "#app/components/secret-dialog";
import {
  useCreateWebhook,
  useDeleteWebhook,
  useRotateWebhookSecret,
  useSetWebhookEnabled,
  useUpdateWebhook,
} from "#app/features/developers/api/webhook-mutations";
import { webhooksQueryOptions } from "#app/features/developers/api/webhook-queries";
import { ApiReferenceButton } from "#app/features/developers/components/docs-note";
import { EndpointRow } from "#app/features/developers/components/endpoint-row";
import { WebhookDeliveries } from "#app/features/developers/components/webhook-deliveries";
import { WebhookFormDialog } from "#app/features/developers/components/webhook-form-dialog";
import { useActiveOrg } from "#app/features/organizations";
import { canManageDeveloperTools } from "#app/lib/permissions";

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
  const setEnabled = useSetWebhookEnabled();

  const [form, setForm] = useState<{ endpoint: WebhookEndpoint | null } | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [rotating, setRotating] = useState<WebhookEndpoint | null>(null);
  const [deleting, setDeleting] = useState<WebhookEndpoint | null>(null);
  const [secret, setSecret] = useState<SecretToShow | null>(null);
  // One log is always open: the chosen endpoint's, else the newest one's.
  const viewing = webhooks.data?.find((endpoint) => endpoint.id === viewingId) ?? webhooks.data?.[0];

  function openCreate() {
    setForm({ endpoint: null });
  }

  return (
    <>
      <PageHeader
        title="Webhooks"
        description="Get a signed POST to your server when videos are ready, fail or change."
        actions={
          <>
            <ApiReferenceButton />
            <Button onClick={openCreate}>
              <Plus />
              Add endpoint
            </Button>
          </>
        }
      />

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
          icon={Code02}
          title="No webhooks yet"
          description="Add an endpoint to be told when a video is ready."
        >
          <Button onClick={openCreate}>
            <Plus />
            Add webhook
          </Button>
        </EmptyState>
      ) : null}
      <div className="flex flex-col gap-3">
        {webhooks.data?.map((endpoint) => (
          <EndpointRow
            key={endpoint.id}
            endpoint={endpoint}
            selected={endpoint.id === viewing?.id}
            onEnabledChange={(enabled) => {
              setEnabled.mutate({ webhookId: endpoint.id, enabled });
            }}
            onEdit={() => {
              setForm({ endpoint });
            }}
            onDeliveries={() => {
              setViewingId(endpoint.id);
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
      {viewing ? <WebhookDeliveries key={viewing.id} endpoint={viewing} /> : null}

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
      <SecretDialog
        open={secret !== null}
        title={secret?.title ?? ""}
        description="Copy it now. It is shown only this once."
        warningTitle="Keep it on your server"
        warning="Verify the signature of every delivery with this secret. If it is lost, rotate it."
        onClose={() => {
          setSecret(null);
        }}
      >
        <CopyField id="new-secret" label="Signing secret" value={secret?.value ?? ""} secret="visible" />
      </SecretDialog>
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
