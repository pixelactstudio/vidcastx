import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileKey, Plus, Ban } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { SigningKeyItem } from "#app/features/developers/api/signing-key-queries";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyButton } from "#app/components/copy-button";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useCreateSigningKey, useRevokeSigningKey } from "#app/features/developers/api/signing-key-mutations";
import { signingKeysQueryOptions } from "#app/features/developers/api/signing-key-queries";
import { DocsNote } from "#app/features/developers/components/docs-note";
import { SecretDialog } from "#app/features/developers/components/secret-dialog";
import { SigningKeyNameSchema } from "#app/features/developers/validator/developers-schema";
import { useActiveOrg } from "#app/features/organizations";
import { canManageDeveloperTools } from "#app/lib/permissions";

interface NameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when the key exists; the dialog closes. Rejections keep it open. */
  onCreate: (name: string) => Promise<unknown>;
}

function CreateSigningKeyDialog({ open, onOpenChange, onCreate }: NameDialogProps) {
  const form = useAppForm({
    defaultValues: { name: "" },
    validators: { onSubmit: SigningKeyNameSchema },
    onSubmit: async ({ value }) => {
      try {
        await onCreate(value.name.trim());
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("create signing key dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset({ name: "" });
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogIconHeader icon={FileKey}>
          <DialogTitle>Create a signing key</DialogTitle>
          <DialogDescription>
            Vidcastx makes an RS256 key pair and shows the private key once. Name it after the server that will hold it.
          </DialogDescription>
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" placeholder="Production web server" autoFocus />}
          </form.AppField>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Creating...">Create key</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SigningKeysTable({ keys, onRevoke }: { keys: SigningKeyItem[]; onRevoke: (key: SigningKeyItem) => void }) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Key ID (kid)</TableHead>
            <TableHead className="hidden sm:table-cell">Created</TableHead>
            <TableHead className="hidden sm:table-cell">Last used</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((key) => (
            <TableRow key={key.id}>
              <TableCell>
                <span className="truncate font-medium">{key.name}</span>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-1">
                  <code className="bg-muted px-1.5 py-0.5 font-mono text-sm rounded-md">{key.id}</code>
                  <CopyButton value={key.id} label={`Copy the key ID of ${key.name}`} />
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground hidden sm:table-cell">
                <LocalDate value={key.createdAt} />
              </TableCell>
              <TableCell className="text-muted-foreground hidden sm:table-cell">
                {key.lastUsedAt ? <LocalDate value={key.lastUsedAt} /> : "Never"}
              </TableCell>
              <TableCell className="text-right">
                {key.revokedAt ? (
                  <Badge variant="outline">Revoked</Badge>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Revoke ${key.name}`}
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
    </div>
  );
}

function SigningKeysContent() {
  const { id: orgId } = useActiveOrg();
  const keys = useQuery(signingKeysQueryOptions(orgId));
  const create = useCreateSigningKey();
  const revoke = useRevokeSigningKey();
  const [creating, setCreating] = useState(false);
  const [privateKey, setPrivateKey] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<SigningKeyItem | null>(null);

  return (
    <>
      <PageHeader
        title="Signing keys"
        description="Your servers sign playback tokens for private videos with these keys, without calling the API. Put the key ID in the token's kid header."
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
          title="Could not load the signing keys"
          error={keys.error}
          onRetry={() => {
            void keys.refetch();
          }}
        />
      ) : null}
      {keys.data?.length === 0 ? (
        <EmptyState
          icon={FileKey}
          title="No signing keys yet"
          description="Create a key to sign playback tokens on your own servers. To rotate, create a new key, move to it, then revoke the old one."
        />
      ) : null}
      {keys.data && keys.data.length > 0 ? <SigningKeysTable keys={keys.data} onRevoke={setRevoking} /> : null}

      <CreateSigningKeyDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={async (name) => {
          const created = await create.mutateAsync(name);
          setPrivateKey(created.privateKey);
        }}
      />
      <SecretDialog
        secret={privateKey}
        multiline
        title="Your new private key"
        description="Sign playback tokens with it (RS256). Anyone with this key can play every private video of this organization."
        onClose={() => {
          setPrivateKey(null);
        }}
      />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        icon={Ban}
        title="Revoke this signing key?"
        description={`Tokens signed with "${revoking?.name ?? ""}" stop playing within 30 seconds. This cannot be undone.`}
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

export function SigningKeysPage() {
  const { role } = useActiveOrg();
  return (
    <div className="flex flex-col gap-4">
      {canManageDeveloperTools(role) ? (
        <SigningKeysContent />
      ) : (
        <>
          <PageHeader title="Signing keys" />
          <RestrictedState what="signing keys" />
        </>
      )}
    </div>
  );
}
