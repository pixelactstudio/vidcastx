import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Plus } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { ApiKeyItem } from "#app/features/developers/api/api-key-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useCreateApiKey, useRevokeApiKey } from "#app/features/developers/api/api-key-mutations";
import { apiKeysQueryOptions } from "#app/features/developers/api/api-key-queries";
import { CreateApiKeyDialog } from "#app/features/developers/components/create-api-key-dialog";
import { DocsNote } from "#app/features/developers/components/docs-note";
import { SecretDialog } from "#app/features/developers/components/secret-dialog";
import { useActiveOrg } from "#app/features/organizations";
import { formatDate } from "#app/lib/format";
import { canManageDeveloperTools } from "#app/lib/permissions";

function KeysTable({ keys, onRevoke }: { keys: ApiKeyItem[]; onRevoke: (key: ApiKeyItem) => void }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Key</TableHead>
          <TableHead>Created</TableHead>
          <TableHead>Last used</TableHead>
          <TableHead className="w-0" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((key) => (
          <TableRow key={key.id}>
            <TableCell className="font-medium">{key.name}</TableCell>
            <TableCell className="font-mono text-xs">{key.prefix}…</TableCell>
            <TableCell>{formatDate(key.createdAt)}</TableCell>
            <TableCell>{key.lastUsedAt ? formatDate(key.lastUsedAt) : "Never"}</TableCell>
            <TableCell className="text-right">
              {key.revokedAt ? (
                <Badge variant="outline">Revoked</Badge>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onRevoke(key);
                  }}
                >
                  Revoke
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ApiKeysContent() {
  const { id: orgId } = useActiveOrg();
  const keys = useQuery(apiKeysQueryOptions(orgId));
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ApiKeyItem | null>(null);

  return (
    <>
      <PageHeader
        title="API keys"
        description="Keys let your servers call the VidcastX API with an Authorization: Bearer header."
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

      {keys.isPending ? <Skeleton className="h-32 w-full max-w-3xl" /> : null}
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
      {keys.data && keys.data.length > 0 ? <KeysTable keys={keys.data} onRevoke={setRevoking} /> : null}

      <CreateApiKeyDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={async (name) => {
          const created = await create.mutateAsync(name);
          setSecret(created.secret);
        }}
      />
      <SecretDialog
        secret={secret}
        title="Your new API key"
        description="Use it as a Bearer token. Anyone with the key can act as an admin of this organization."
        onClose={() => {
          setSecret(null);
        }}
      />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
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
