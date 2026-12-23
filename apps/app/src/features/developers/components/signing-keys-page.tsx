import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy01, FileLock01, Plus, SlashCircle01 } from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { DropdownMenuItem, DropdownMenuItemText, DropdownMenuSeparator } from "@vidcastx/ui/components/dropdown-menu";

import type { Column } from "#app/components/data-table";
import type { SigningKeyItem } from "#app/features/developers/api/signing-key-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyButton } from "#app/components/copy-button";
import { DataTable } from "#app/components/data-table";
import { DialogCancel } from "#app/components/dialog-parts";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { ListRow } from "#app/components/list-row";
import { PageHeader } from "#app/components/page-header";
import { SecretDialog } from "#app/components/secret-dialog";
import { StatusBadge } from "#app/components/status-badge";
import { env } from "#app/env";
import { useCreateSigningKey, useRevokeSigningKey } from "#app/features/developers/api/signing-key-mutations";
import { signingKeysQueryOptions } from "#app/features/developers/api/signing-key-queries";
import { ApiReferenceLink } from "#app/features/developers/components/api-reference-link";
import { ManagersOnly } from "#app/features/developers/components/developer-page";
import { PrivateKeyBlock } from "#app/features/developers/components/private-key-block";
import { RowMenu } from "#app/features/developers/components/row-menu";
import { PlaybackTokenExample } from "#app/features/developers/components/signing-key-help";
import { SigningKeyNameSchema } from "#app/features/developers/validator/developers-schema";
import { useActiveOrg } from "#app/features/organizations";
import { formatDay, formatDayOrTime, formatDayShort } from "#app/lib/format";
import { useCopy } from "#app/lib/use-copy";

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
        <DialogHeader>
          <DialogTitle>Create a signing key</DialogTitle>
          <DialogDescription>
            {env.VITE_PRODUCT_NAME} makes an RS256 key pair and shows the private key once.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(field) => (
              <field.TextField label="Name" description="Name it after the server that will hold it." autoFocus />
            )}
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

type OnRevoke = (key: SigningKeyItem) => void;

/** On a phone the row has no room for the ID, so its menu copies it. */
function KeyMenu({ signingKey, onRevoke }: { signingKey: SigningKeyItem; onRevoke: OnRevoke }) {
  const { copy } = useCopy();
  async function copyId() {
    if (await copy(signingKey.id)) toast.success("Key ID copied");
  }
  return (
    <RowMenu label={`Actions for ${signingKey.name}`}>
      <DropdownMenuItem
        onClick={() => {
          void copyId();
        }}
      >
        <Copy01 />
        <DropdownMenuItemText
          title="Copy key ID"
          description={<span className="font-mono break-all">{signingKey.id}</span>}
        />
      </DropdownMenuItem>
      {signingKey.revokedAt ? null : (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              onRevoke(signingKey);
            }}
          >
            <SlashCircle01 />
            Revoke
          </DropdownMenuItem>
        </>
      )}
    </RowMenu>
  );
}

function keyColumns(onRevoke: OnRevoke): readonly Column<SigningKeyItem>[] {
  return [
    {
      key: "name",
      header: "Name",
      className: "max-w-0 whitespace-normal",
      cell: (key) => (
        <div className="flex min-w-0 flex-col">
          <span className="text-foreground truncate font-medium">{key.name}</span>
          <code className="text-muted-foreground truncate font-mono text-xs xl:hidden">{key.id}</code>
        </div>
      ),
    },
    {
      key: "id",
      header: "Key ID (kid)",
      className: "w-60 max-xl:hidden",
      cell: (key) => (
        <span className="flex items-center gap-1">
          <code className="truncate font-mono text-xs">{key.id}</code>
          <CopyButton value={key.id} label={`Copy the key ID of ${key.name}`} iconOnly />
        </span>
      ),
    },
    {
      key: "created",
      header: "Created",
      className: "w-32",
      cell: (key) => (
        <span title={key.createdBy ? `Created by ${key.createdBy.name}` : undefined}>{formatDay(key.createdAt)}</span>
      ),
    },
    {
      key: "used",
      header: "Last used",
      className: "w-32 max-xl:hidden",
      cell: (key) => (key.lastUsedAt ? formatDayOrTime(key.lastUsedAt) : "Never"),
    },
    {
      key: "status",
      header: "Status",
      className: "w-32",
      cell: (key) => <StatusBadge status={key.revokedAt ? "Revoked" : "Active"} quiet />,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-24 text-right",
      cell: (key) =>
        key.revokedAt ? null : (
          <Button
            variant="outline"
            size="xs"
            aria-label={`Revoke ${key.name}`}
            onClick={() => {
              onRevoke(key);
            }}
          >
            Revoke
          </Button>
        ),
    },
  ];
}

function KeyListRow({ signingKey, onRevoke }: { signingKey: SigningKeyItem; onRevoke: OnRevoke }) {
  const used = signingKey.lastUsedAt ? `Used ${formatDayShort(signingKey.lastUsedAt)}` : "Never used";
  return (
    <ListRow
      title={signingKey.name}
      description={`Created ${formatDayShort(signingKey.createdAt)} · ${used}`}
      end={
        <>
          {signingKey.revokedAt ? <StatusBadge status="Revoked" /> : null}
          <KeyMenu signingKey={signingKey} onRevoke={onRevoke} />
        </>
      }
    />
  );
}

const ROTATION =
  "Create a key to sign playback tokens on your own servers. To change a key later, create a new one, move to it, then revoke the old one.";

function SigningKeysContent() {
  const { id: orgId } = useActiveOrg();
  const keys = useQuery(signingKeysQueryOptions(orgId));
  const create = useCreateSigningKey();
  const revoke = useRevokeSigningKey();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ id: string; privateKey: string } | null>(null);
  const [revoking, setRevoking] = useState<SigningKeyItem | null>(null);
  const empty = keys.data?.length === 0;

  function openCreate() {
    setCreating(true);
  }

  return (
    <>
      <PageHeader
        title="Signing keys"
        description={
          <span className="block max-w-140">
            Your servers sign playback tokens for private videos with these keys, without calling the API. Put the key
            ID in the token’s kid header.
          </span>
        }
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
          title="Could not load the signing keys"
          error={keys.error}
          note="Your keys keep working."
          onRetry={() => {
            void keys.refetch();
          }}
        />
      ) : empty ? (
        <EmptyState icon={FileLock01} title="No signing keys yet" description={ROTATION}>
          <Button onClick={openCreate}>Create key</Button>
        </EmptyState>
      ) : (
        <DataTable
          label="Signing keys"
          columns={keyColumns(setRevoking)}
          rows={keys.data ?? []}
          rowKey={(key) => key.id}
          loading={keys.isPending ? 5 : undefined}
          phone={(key) => <KeyListRow key={key.id} signingKey={key} onRevoke={setRevoking} />}
        />
      )}

      {keys.data ? <PlaybackTokenExample keyId={keys.data.find((key) => key.revokedAt === null)?.id} /> : null}

      <CreateSigningKeyDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={async (name) => {
          const key = await create.mutateAsync(name);
          setCreated({ id: key.id, privateKey: key.privateKey });
        }}
      />
      <SecretDialog
        className="md:w-180"
        open={created !== null}
        title="Your new private key"
        description="Sign playback tokens with it (RS256). Anyone with this key can play every private video."
        warningTitle="This is the only time the private key is shown"
        warning="Store it somewhere safe now."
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
        title="Revoke this signing key?"
        description={`Tokens signed with “${revoking?.name ?? ""}” stop playing within 30 seconds. This cannot be undone.`}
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
  return (
    <ManagersOnly title="Signing keys" what="signing keys">
      <SigningKeysContent />
    </ManagersOnly>
  );
}
