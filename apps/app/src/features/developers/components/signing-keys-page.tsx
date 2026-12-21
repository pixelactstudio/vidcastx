import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileKey, Plus, RefreshCw } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SigningKeyItem } from "#app/features/developers/api/signing-key-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyButton } from "#app/components/copy-button";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { LocalDate } from "#app/components/local-date";
import { RelativeDate } from "#app/components/relative-date";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useCreateSigningKey, useRevokeSigningKey } from "#app/features/developers/api/signing-key-mutations";
import { signingKeysQueryOptions } from "#app/features/developers/api/signing-key-queries";
import { DocsNote } from "#app/features/developers/components/docs-note";
import { PlaybackTokenCard, PrivateKeyNotes } from "#app/features/developers/components/signing-key-help";
import { PrivateKeyBlock, SecretDialog } from "#app/features/developers/components/secret-dialog";
import { SIGNED_PLAYBACK_PATH } from "#app/features/developers/utils/docs-url";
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
            Create a key to sign playback tokens on your own servers. To rotate, create a new key, move to it, then
            revoke the old one.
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
            <TableHead>Key ID (kid)</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Created by</TableHead>
            <TableHead>Last used</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((key) => (
            <TableRow key={key.id} className={cn(key.revokedAt && "text-muted-foreground")}>
              <TableCell className="py-3">
                <div className="flex items-center gap-1">
                  <code className="font-mono text-sm font-medium">{key.id}</code>
                  <CopyButton value={key.id} label={`Copy the key ID of ${key.name}`} iconOnly />
                </div>
                <span className="text-muted-foreground block truncate text-xs">{key.name}</span>
              </TableCell>
              <TableCell className="text-muted-foreground">
                <LocalDate value={key.createdAt} />
              </TableCell>
              <TableCell className="text-muted-foreground">{key.createdBy?.name ?? "—"}</TableCell>
              <TableCell className="text-muted-foreground">
                {key.lastUsedAt ? <RelativeDate value={key.lastUsedAt} /> : "Never"}
              </TableCell>
              <TableCell>
                {key.revokedAt ? <Badge variant="secondary">Revoked</Badge> : <Badge variant="success">Active</Badge>}
              </TableCell>
              <TableCell className="text-right">
                {key.revokedAt ? null : (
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

function CreateSigningKeyButton({ onClick }: { onClick: () => void }) {
  return (
    <Button onClick={onClick}>
      <Plus />
      Create a signing key
    </Button>
  );
}

function SigningKeysContent() {
  const { id: orgId } = useActiveOrg();
  const keys = useQuery(signingKeysQueryOptions(orgId));
  const create = useCreateSigningKey();
  const revoke = useRevokeSigningKey();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ id: string; privateKey: string } | null>(null);
  const [revoking, setRevoking] = useState<SigningKeyItem | null>(null);

  function openCreate() {
    setCreating(true);
  }

  return (
    <>
      <PageHeader
        title="Signing keys"
        description="Your servers sign playback tokens for private videos with these keys, without calling the API."
        actions={
          // With no keys yet, the empty state carries the button.
          keys.data?.length === 0 ? null : <CreateSigningKeyButton onClick={openCreate} />
        }
      />
      <DocsNote
        icon={RefreshCw}
        text="To rotate, create a new key, move your servers to it, then revoke the old one. Put the key ID in the token's kid header."
        linkLabel="Signed playback guide"
        path={SIGNED_PLAYBACK_PATH}
      />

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
          description="Sign playback tokens on your own servers, without calling the API."
        >
          <CreateSigningKeyButton onClick={openCreate} />
        </EmptyState>
      ) : null}
      {keys.data && keys.data.length > 0 ? <SigningKeysTable keys={keys.data} onRevoke={setRevoking} /> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <PlaybackTokenCard keyId={keys.data?.find((key) => key.revokedAt === null)?.id} />
        <PrivateKeyNotes />
      </div>

      <CreateSigningKeyDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={async (name) => {
          const key = await create.mutateAsync(name);
          setCreated({ id: key.id, privateKey: key.privateKey });
        }}
      />
      <SecretDialog
        open={created !== null}
        icon={FileKey}
        title="Your new private key"
        description="Sign playback tokens with it (RS256). Anyone with this key can play every private video of this organization."
        warning="This is the only time the private key is shown. Store it in your server's secret manager now; if it leaks, revoke it."
        onClose={() => {
          setCreated(null);
        }}
      >
        {created ? <PrivateKeyBlock keyId={created.id} privateKey={created.privateKey} /> : null}
      </SecretDialog>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        icon={FileKey}
        title="Revoke this signing key?"
        description={`Tokens signed with "${revoking?.name ?? ""}" stop working within 30 seconds, so private videos stop playing where it is used.`}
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
