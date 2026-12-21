import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Plus, Ban } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { ApiKeyItem } from "#app/features/developers/api/api-key-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useCreateApiKey, useRevokeApiKey, useUpdateApiKey } from "#app/features/developers/api/api-key-mutations";
import { apiKeysQueryOptions } from "#app/features/developers/api/api-key-queries";
import { CreateApiKeyDialog } from "#app/features/developers/components/create-api-key-dialog";
import { DocsNote } from "#app/features/developers/components/docs-note";
import { SecretDialog } from "#app/features/developers/components/secret-dialog";
import { describeScopes } from "#app/features/developers/utils/api-key-access";
import { useActiveOrg } from "#app/features/organizations";
import { canManageDeveloperTools } from "#app/lib/permissions";

/** When a key expires; a past date reads as expired. */
function KeyExpiry({ expiresAt }: { expiresAt: ApiKeyItem["expiresAt"] }) {
  if (expiresAt === null) return "Never";
  if (new Date(expiresAt).getTime() <= Date.now()) return <Badge variant="outline">Expired</Badge>;
  return <LocalDate value={expiresAt} />;
}

interface KeysTableProps {
  keys: ApiKeyItem[];
  onEdit: (key: ApiKeyItem) => void;
  onRevoke: (key: ApiKeyItem) => void;
}

function KeysTable({ keys, onEdit, onRevoke }: KeysTableProps) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Key</TableHead>
            <TableHead className="hidden lg:table-cell">Access</TableHead>
            <TableHead className="hidden md:table-cell">Created by</TableHead>
            <TableHead className="hidden sm:table-cell">Created</TableHead>
            <TableHead className="hidden sm:table-cell">Last used</TableHead>
            <TableHead className="hidden md:table-cell">Expires</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((key) => (
            <TableRow key={key.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center">
                    <KeyRound className="size-3.5" aria-hidden />
                  </span>
                  <span className="truncate font-medium">{key.name}</span>
                </div>
              </TableCell>
              <TableCell>
                <code className="bg-muted rounded-md px-1.5 py-0.5 font-mono text-sm">{key.prefix}…</code>
              </TableCell>
              <TableCell className="text-muted-foreground hidden max-w-64 truncate lg:table-cell">
                <span title={describeScopes(key.scopes)}>{describeScopes(key.scopes)}</span>
              </TableCell>
              <TableCell className="text-muted-foreground hidden md:table-cell">
                {key.createdBy ? <span title={key.createdBy.email}>{key.createdBy.name}</span> : "A former member"}
              </TableCell>
              <TableCell className="text-muted-foreground hidden sm:table-cell">
                <LocalDate value={key.createdAt} />
              </TableCell>
              <TableCell className="text-muted-foreground hidden sm:table-cell">
                {key.lastUsedAt ? <LocalDate value={key.lastUsedAt} /> : "Never"}
              </TableCell>
              <TableCell className="text-muted-foreground hidden md:table-cell">
                <KeyExpiry expiresAt={key.expiresAt} />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  {key.revokedAt ? null : (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Edit ${key.name}`}
                      onClick={() => {
                        onEdit(key);
                      }}
                    >
                      Edit
                    </Button>
                  )}
                  {key.revokedAt ? (
                    <Badge variant="outline">Revoked</Badge>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        onRevoke(key);
                      }}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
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

  return (
    <>
      <PageHeader
        title="API keys"
        description="Keys let your servers call the Vidcastx API with an Authorization: Bearer header."
        actions={
          <Button
            onClick={() => {
              setCreating(true);
            }}
          >
            <Plus />
            Create key
          </Button>
        }
      />
      <DocsNote />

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
          icon={KeyRound}
          title="No API keys yet"
          description="Create a key to call the API from your own code."
        />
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
        secret={secret}
        title="Your new API key"
        description="Use it as a Bearer token. Anyone with the key can do what its access allows."
        onClose={() => {
          setSecret(null);
        }}
      />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        icon={Ban}
        title="Revoke this key?"
        description={`Anything using "${revoking?.name ?? ""}" stops working right away. This cannot be undone.`}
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
