import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsVertical, Plus } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { Column } from "#app/components/data-table";
import type { PlaybackIdItem } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyButton } from "#app/components/copy-button";
import { DataTable } from "#app/components/data-table";
import { DialogCancel } from "#app/components/dialog-parts";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { RadioCards } from "#app/components/radio-cards";
import { Section } from "#app/components/section";
import { useActiveOrg } from "#app/features/organizations";
import { useCreatePlaybackId, useRevokePlaybackId } from "#app/features/videos/api/video-mutations";
import { playbackIdsQueryOptions } from "#app/features/videos/api/video-queries";

const POLICIES = [
  { value: "public", label: "Public", hint: "Plays for anyone who has the ID." },
  { value: "signed", label: "Signed", hint: "Plays only with a token from your server." },
] as const;

type Policy = (typeof POLICIES)[number]["value"];

const POLICY_NAMES = { public: "Public", signed: "Signed" } as const satisfies Record<Policy, string>;

/** The API's limit for a label. */
const MAX_LABEL_LENGTH = 100;

/** How many IDs show before "Show all". */
const FIRST_IDS = 6;

function AddPlaybackIdDialog({
  videoId,
  open,
  onOpenChange,
}: {
  videoId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const create = useCreatePlaybackId(videoId);
  const [policy, setPolicy] = useState<Policy>("public");
  const [label, setLabel] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a playback ID</DialogTitle>
          <DialogDescription>The video then plays under one more ID. The others stay as they are.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = label.trim();
            create.mutate(trimmed === "" ? { policy } : { policy, label: trimmed }, {
              onSuccess: () => {
                onOpenChange(false);
                setLabel("");
              },
            });
          }}
        >
          <RadioCards
            id="playback-policy"
            label="Policy"
            hideLabel
            value={policy}
            options={POLICIES}
            onChange={setPolicy}
            className="gap-2 sm:grid-cols-2"
          />
          <Field>
            <FieldLabel htmlFor="playback-label">Label (optional)</FieldLabel>
            <Input
              id="playback-label"
              placeholder="Press kit"
              maxLength={MAX_LABEL_LENGTH}
              value={label}
              onChange={(event) => {
                setLabel(event.target.value);
              }}
            />
          </Field>
          <DialogFooter>
            <DialogCancel />
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? <Spinner /> : null}
              Add playback ID
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PlaybackId({ item }: { item: PlaybackIdItem }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <code className="text-foreground truncate font-mono text-sm">{item.id}</code>
      <CopyButton value={item.id} label={`Copy ${item.id}`} iconOnly />
      {item.default ? <Badge variant="outline">Default</Badge> : null}
      {item.label ? <span className="text-muted-foreground truncate">{item.label}</span> : null}
    </span>
  );
}

/** The video's playback IDs, each with its own policy (MKT-30). */
export function PlaybackIds({ videoId, canManage }: { videoId: string; canManage: boolean }) {
  const { id: orgId } = useActiveOrg();
  const ids = useQuery(playbackIdsQueryOptions(orgId, videoId));
  const revoke = useRevokePlaybackId(videoId);
  const [adding, setAdding] = useState(false);
  const [revoking, setRevoking] = useState<PlaybackIdItem | null>(null);
  const [all, setAll] = useState(false);
  const rows = ids.data ?? [];

  const revokeButton = (item: PlaybackIdItem) =>
    canManage && !item.default ? (
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:h-11"
        aria-label={`Revoke ${item.id}`}
        onClick={() => {
          setRevoking(item);
        }}
      >
        Revoke
      </Button>
    ) : null;

  const columns: Column<PlaybackIdItem>[] = [
    { key: "id", header: "Playback ID", className: "w-full max-w-0", cell: (item) => <PlaybackId item={item} /> },
    {
      key: "policy",
      header: "Policy",
      cell: (item) => <span className="inline-block w-29">{POLICY_NAMES[item.policy]}</span>,
    },
    {
      key: "revoke",
      header: <span className="sr-only">Revoke</span>,
      cell: (item) => <span className="flex w-18 justify-end">{revokeButton(item)}</span>,
    },
  ];

  return (
    <Section
      title="Playback IDs"
      count={rows.length > FIRST_IDS ? rows.length : undefined}
      description={
        <span className="max-md:hidden">One video can play under several IDs, each public or signed on its own.</span>
      }
      actions={
        canManage ? (
          <Button
            variant="outline"
            aria-label="Add playback ID"
            onClick={() => {
              setAdding(true);
            }}
          >
            <Plus />
            <span>
              Add<span className="max-md:hidden"> playback ID</span>
            </span>
          </Button>
        ) : null
      }
    >
      {ids.isLoadingError ? (
        <ErrorState
          title="Could not load the playback IDs"
          error={ids.error}
          onRetry={() => {
            void ids.refetch();
          }}
        />
      ) : null}
      {ids.isPending || rows.length > 0 ? (
        <DataTable
          label="Playback IDs"
          columns={columns}
          rows={all ? rows : rows.slice(0, FIRST_IDS)}
          rowKey={(item) => item.id}
          loading={ids.isPending ? 2 : undefined}
          phone={(item) => (
            <ListRow
              key={item.id}
              title={<span className="font-mono">{item.id}</span>}
              description={[POLICY_NAMES[item.policy], item.default ? "Default" : item.label]
                .filter(Boolean)
                .join(" · ")}
              end={
                <>
                  <CopyButton value={item.id} label={`Copy ${item.id}`} iconOnly />
                  {canManage && !item.default ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="ghost" size="icon" aria-label={`More for ${item.id}`} />}
                      >
                        <DotsVertical />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => {
                            setRevoking(item);
                          }}
                        >
                          Revoke
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </>
              }
            />
          )}
        />
      ) : null}
      {rows.length > FIRST_IDS && !all ? (
        <Button
          variant="outline"
          className="self-center"
          onClick={() => {
            setAll(true);
          }}
        >
          Show all {rows.length} playback IDs
        </Button>
      ) : null}
      <AddPlaybackIdDialog videoId={videoId} open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title="Revoke this playback ID?"
        description={`Players and links that use ${revoking?.id ?? ""} stop working right away. The video and its other IDs keep playing. This cannot be undone.`}
        confirmLabel="Revoke ID"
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
    </Section>
  );
}
