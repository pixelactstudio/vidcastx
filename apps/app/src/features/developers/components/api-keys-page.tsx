import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsHorizontal, Edit02, Key01, Plus, SlashCircle01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import { CopyField } from "#app/components/copy-field";
import { SecretDialog } from "#app/components/secret-dialog";
import type { ApiKeyItem } from "#app/features/developers/api/api-key-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { RelativeDate } from "#app/components/relative-date";
import { RestrictedState } from "#app/components/restricted-state";
import { useCreateApiKey, useRevokeApiKey, useUpdateApiKey } from "#app/features/developers/api/api-key-mutations";
import { apiKeysQueryOptions } from "#app/features/developers/api/api-key-queries";
import { CreateApiKeyDialog } from "#app/features/developers/components/create-api-key-dialog";
import { DocsNote } from "#app/features/developers/components/docs-note";
import { accessChip, describeScopes, isStaleKey } from "#app/features/developers/utils/api-key-access";
import { useActiveOrg } from "#app/features/organizations";
import { canManageDeveloperTools } from "#app/lib/permissions";

/** When a key expires, or was revoked; a past expiry reads as expired. */
function KeyExpiry({ apiKey }: { apiKey: ApiKeyItem }) {
  if (apiKey.revokedAt) {
    return (
      <>
        Revoked <LocalDate value={apiKey.revokedAt} />
      </>
    );
  }
  if (apiKey.expiresAt === null) return "Never";
  if (new Date(apiKey.expiresAt).getTime() <= Date.now()) return <Badge variant="outline">Expired</Badge>;
  return <LocalDate value={apiKey.expiresAt} />;
}

function AccessBadge({ apiKey }: { apiKey: ApiKeyItem }) {
  if (apiKey.revokedAt) return <Badge variant="secondary">Revoked</Badge>;
  return (
    <Badge
      variant={apiKey.scopes.includes("admin") ? "default" : "secondary"}
      className="max-w-64"
      title={describeScopes(apiKey.scopes)}
    >
      <span className="truncate">{accessChip(apiKey.scopes)}</span>
    </Badge>
  );
}

interface KeysTableProps {
  keys: ApiKeyItem[];
  onEdit: (key: ApiKeyItem) => void;
  onRevoke: (key: ApiKeyItem) => void;
}

function KeyRow({ apiKey, onEdit, onRevoke }: { apiKey: ApiKeyItem } & Omit<KeysTableProps, "keys">) {
  const [now] = useState(() => Date.now());
  const revoked = apiKey.revokedAt !== null;
  const stale = !revoked && apiKey.lastUsedAt !== null && isStaleKey(apiKey.lastUsedAt, now);
  return (
    <TableRow className={cn(revoked && "text-muted-foreground")}>
      <TableCell className="py-4">
        <div className="flex flex-col">
          <span className="truncate font-medium">{apiKey.name}</span>
          <span className="text-muted-foreground text-xs">{apiKey.type === "owner" ? "Owner key" : "Service key"}</span>
        </div>
      </TableCell>
      <TableCell>
        <code className="font-mono text-sm">{apiKey.prefix}••••</code>
      </TableCell>
      <TableCell>
        <AccessBadge apiKey={apiKey} />
      </TableCell>
      <TableCell className="text-muted-foreground">
        <span title={apiKey.createdBy?.email}>{apiKey.createdBy?.name ?? "A former member"}</span>
        {" · "}
        <LocalDate value={apiKey.createdAt} />
      </TableCell>
      <TableCell className={cn("text-muted-foreground", stale && "text-warning")}>
        {apiKey.lastUsedAt ? <RelativeDate value={apiKey.lastUsedAt} /> : "Never"}
      </TableCell>
      <TableCell className="text-muted-foreground">
        <KeyExpiry apiKey={apiKey} />
      </TableCell>
      <TableCell className="text-right">
        {revoked ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${apiKey.name}`} />}
            >
              <DotsHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => {
                  onEdit(apiKey);
                }}
              >
                <Edit02 />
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
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </TableCell>
    </TableRow>
  );
}

function KeysTable({ keys, onEdit, onRevoke }: KeysTableProps) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Key</TableHead>
            <TableHead>Access</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Last used</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((key) => (
            <KeyRow key={key.id} apiKey={key} onEdit={onEdit} onRevoke={onRevoke} />
          ))}
        </TableBody>
      </Table>
    </div>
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

  function openCreate() {
    setCreating(true);
  }

  return (
    <>
      <PageHeader
        title="API keys"
        description="Keys let your servers call the Vidcastx API with an Authorization: Bearer header."
        actions={
          // With no keys yet, the empty state carries the button.
          keys.data?.length === 0 ? null : <CreateKeyButton onClick={openCreate} />
        }
      />
      <DocsNote
        icon={Key01}
        text="A key acts as an admin of the organization, except for managing keys. Give each service its own key, with only the access it needs."
        linkLabel="API reference"
      />

      {keys.isPending ? <Skeleton className="h-32 w-full" /> : null}
      {keys.isError ? (
        <ErrorState
          title="Could not load the API keys"
          error={keys.error}
          onRetry={() => {
            void keys.refetch();
          }}
        />
      ) : null}
      {keys.data?.length === 0 ? (
        <EmptyState
          icon={Key01}
          title="No API keys yet"
          description="Create a key to call the API from your own code."
        >
          <CreateKeyButton onClick={openCreate} />
        </EmptyState>
      ) : null}
      {keys.data && keys.data.length > 0 ? (
        <KeysTable keys={keys.data} onEdit={setEditing} onRevoke={setRevoking} />
      ) : null}

      <CreateApiKeyDialog
        open={creating}
        onOpenChange={setCreating}
        onSubmit={async (input) => {
          const created = await create.mutateAsync(input);
          setSecret(created.secret);
        }}
      />
      <CreateApiKeyDialog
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
        description="Copy it now. It is shown only this once."
        warningTitle="Keep it on your server"
        warning="Anyone with the key can do what its access allows. If it is lost or leaked, revoke it and create a new one."
        onClose={() => {
          setSecret(null);
        }}
      >
        <CopyField id="new-secret" label="API key" value={secret ?? ""} secret="visible" />
      </SecretDialog>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title="Revoke this key?"
        description={`Anything using "${revoking?.name ?? ""}" gets 401 errors right away. This cannot be undone.`}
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

function CreateKeyButton({ onClick }: { onClick: () => void }) {
  return (
    <Button onClick={onClick}>
      <Plus />
      Create key
    </Button>
  );
}

export function ApiKeysPage() {
  const { role } = useActiveOrg();
  return (
    <div className="flex flex-col gap-4">
      {canManageDeveloperTools(role) ? (
        <ApiKeysContent />
      ) : (
        <>
          <PageHeader title="API keys" />
          <RestrictedState what="API keys" />
        </>
      )}
    </div>
  );
}
