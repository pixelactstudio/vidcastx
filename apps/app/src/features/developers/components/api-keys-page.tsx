import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Edit01, Key01, Plus, SlashCircle01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@vidcastx/ui/components/dropdown-menu";
import { cn } from "@vidcastx/ui/lib/utils";

import type { Column } from "#app/components/data-table";
import type { ApiKeyItem } from "#app/features/developers/api/api-key-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { PageHeader } from "#app/components/page-header";
import { SecretDialog } from "#app/components/secret-dialog";
import { StatusBadge } from "#app/components/status-badge";
import { env } from "#app/env";
import { useCreateApiKey, useRevokeApiKey, useUpdateApiKey } from "#app/features/developers/api/api-key-mutations";
import { apiKeysQueryOptions } from "#app/features/developers/api/api-key-queries";
import { ApiKeyDialog } from "#app/features/developers/components/api-key-dialog";
import { ApiReferenceLink } from "#app/features/developers/components/api-reference-link";
import { ManagersOnly } from "#app/features/developers/components/developer-page";
import { RowMenu } from "#app/features/developers/components/row-menu";
import { isStaleKey, scopeLines, scopeSummary } from "#app/features/developers/utils/api-key-access";
import { useActiveOrg } from "#app/features/organizations";
import { formatDay, formatDayOrTime, formatDayShort } from "#app/lib/format";

interface RowActions {
  onEdit: (key: ApiKeyItem) => void;
  onRevoke: (key: ApiKeyItem) => void;
}

function creator(key: ApiKeyItem): string {
  const name = key.createdBy?.name ?? "a former member";
  return key.type === "owner" ? `Created by ${name} · Owner key` : `Created by ${name}`;
}

/** Revoked and expired keys carry a badge; a key that still works shows its date, or "Never". */
function keyState(key: ApiKeyItem) {
  if (key.revokedAt) return <StatusBadge status="Revoked" />;
  if (key.expiresAt !== null && new Date(key.expiresAt).getTime() <= Date.now()) {
    return <StatusBadge status="Expired" />;
  }
  return null;
}

/** A key nobody used for a month may no longer be needed, so its date stands out. */
function LastUsed({ apiKey, now }: { apiKey: ApiKeyItem; now: number }) {
  if (!apiKey.lastUsedAt) return "Never";
  const stale = !apiKey.revokedAt && isStaleKey(apiKey.lastUsedAt, now);
  return (
    <span className={cn(stale && "text-warning")} title={stale ? "Not used for over 30 days" : undefined}>
      {formatDayOrTime(apiKey.lastUsedAt)}
    </span>
  );
}

function KeyMenu({ apiKey, onEdit, onRevoke }: { apiKey: ApiKeyItem } & RowActions) {
  if (apiKey.revokedAt) return null;
  return (
    <RowMenu
      label={`Actions for ${apiKey.name}`}
      heading={apiKey.name}
      detail={`${apiKey.prefix}… · Created ${formatDay(apiKey.createdAt)} by ${apiKey.createdBy?.name ?? "a former member"}`}
    >
      <DropdownMenuItem
        onClick={() => {
          onEdit(apiKey);
        }}
      >
        <Edit01 />
        Edit
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        variant="destructive"
        onClick={() => {
          onRevoke(apiKey);
        }}
      >
        <SlashCircle01 />
        Revoke
      </DropdownMenuItem>
    </RowMenu>
  );
}

function keyColumns(actions: RowActions, now: number): readonly Column<ApiKeyItem>[] {
  return [
    {
      key: "name",
      header: "Name",
      className: "max-w-0 whitespace-normal",
      cell: (key) => (
        <div className="flex min-w-0 flex-col">
          <span className="text-foreground truncate font-medium">{key.name}</span>
          <span className="text-muted-foreground truncate" title={key.createdBy?.email}>
            {creator(key)}
          </span>
          {/* Under 1280 the columns beside it are gone. */}
          <span className="text-muted-foreground truncate xl:hidden">
            {scopeSummary(key.scopes)} · Used <LastUsed apiKey={key} now={now} />
          </span>
        </div>
      ),
    },
    {
      key: "key",
      header: "Key",
      className: "w-44 max-xl:hidden",
      cell: (key) => <code className="font-mono text-xs">{key.prefix}…</code>,
    },
    {
      key: "access",
      header: "Access",
      className: "w-56 max-xl:hidden",
      cell: (key) => (
        <div className="flex flex-col">
          {scopeLines(key.scopes).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      ),
    },
    { key: "created", header: "Created", className: "w-32", cell: (key) => formatDay(key.createdAt) },
    {
      key: "used",
      header: "Last used",
      className: "w-32 max-xl:hidden",
      cell: (key) => <LastUsed apiKey={key} now={now} />,
    },
    {
      key: "expires",
      header: "Expires",
      className: "w-28",
      cell: (key) => keyState(key) ?? (key.expiresAt ? formatDay(key.expiresAt) : "Never"),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-12 text-right",
      cell: (key) => <KeyMenu apiKey={key} {...actions} />,
    },
  ];
}

function KeyListRow({ apiKey, ...actions }: { apiKey: ApiKeyItem } & RowActions) {
  const used = apiKey.lastUsedAt ? `Used ${formatDayShort(apiKey.lastUsedAt)}` : "Never used";
  return (
    <ListRow
      title={apiKey.name}
      description={`${used} · ${scopeSummary(apiKey.scopes)}`}
      end={
        <>
          {keyState(apiKey)}
          <KeyMenu apiKey={apiKey} {...actions} />
        </>
      }
    />
  );
}

function ApiKeysContent() {
  const { id: orgId } = useActiveOrg();
  const keys = useQuery(apiKeysQueryOptions(orgId));
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const update = useUpdateApiKey();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ApiKeyItem | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ApiKeyItem | null>(null);
  const [now] = useState(() => Date.now());
  const empty = keys.data?.length === 0;
  const actions = { onEdit: setEditing, onRevoke: setRevoking };

  function openCreate() {
    setCreating(true);
  }

  return (
    <>
      <PageHeader
        title="API keys"
        description={`Keys let your servers call the ${env.VITE_PRODUCT_NAME} API with an Authorization: Bearer header.`}
        inlineActions
        actions={
          <>
            <ApiReferenceLink variant={empty ? "outline" : "ghost"} />
            {/* With no keys yet, the empty state carries the button. */}
            {empty ? null : (
              <Button onClick={openCreate}>
                <Plus />
                Create key
              </Button>
            )}
          </>
        }
      />

      {keys.isLoadingError ? (
        <ErrorState
          title="Could not load the API keys"
          error={keys.error}
          note="Your keys keep working."
          onRetry={() => {
            void keys.refetch();
          }}
        />
      ) : empty ? (
        <EmptyState icon={Key01} title="No API keys yet" description="Create a key to call the API from your own code.">
          <Button onClick={openCreate}>Create key</Button>
        </EmptyState>
      ) : (
        <DataTable
          label="API keys"
          columns={keyColumns(actions, now)}
          rows={keys.data ?? []}
          rowKey={(key) => key.id}
          loading={keys.isPending ? 5 : undefined}
          phone={(key) => <KeyListRow key={key.id} apiKey={key} {...actions} />}
        />
      )}

      <ApiKeyDialog
        open={creating}
        onOpenChange={setCreating}
        onSubmit={async (input) => {
          const created = await create.mutateAsync(input);
          setSecret(created.secret);
        }}
      />
      <ApiKeyDialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        editing={editing}
        onSubmit={async ({ name, scopes }) => {
          if (editing) await update.mutateAsync({ keyId: editing.id, name, scopes });
        }}
      />
      <SecretDialog
        open={secret !== null}
        title="Your new API key"
        description="Use it as a Bearer token. Anyone with the key has its access."
        warningTitle="This is the only time the key is shown"
        warning="Store it somewhere safe now."
        onClose={() => {
          setSecret(null);
        }}
      >
        <CopyField id="new-secret" label="API key" value={secret ?? ""} />
      </SecretDialog>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title="Revoke this key?"
        description={`Anything using “${revoking?.name ?? ""}” stops working right away. This cannot be undone.`}
        confirmLabel="Revoke key"
        destructive
        pending={revoke.isPending}
        onConfirm={() => {
          if (!revoking) return;
          revoke.mutate(revoking.id, {
            onSuccess: () => {
              setRevoking(null);
            },
          });
        }}
      />
    </>
  );
}

export function ApiKeysPage() {
  return (
    <ManagersOnly title="API keys" what="API keys">
      <ApiKeysContent />
    </ManagersOnly>
  );
}
