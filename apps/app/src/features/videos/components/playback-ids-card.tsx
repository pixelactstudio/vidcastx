import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, Copy, KeyRound, MoreHorizontal, Plus } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { PlaybackIdItem } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { ErrorState } from "#app/components/error-state";
import { RadioCards } from "#app/components/radio-cards";
import { Spinner } from "#app/components/spinner";
import { useActiveOrg } from "#app/features/organizations";
import { useCreatePlaybackId, useRevokePlaybackId } from "#app/features/videos/api/video-mutations";
import { playbackIdsQueryOptions } from "#app/features/videos/api/video-queries";
import { useCopy } from "#app/lib/use-copy";

const POLICIES = [
  { value: "public", label: "Public", hint: "Plays for anyone who has the ID." },
  { value: "signed", label: "Signed", hint: "Needs a playback token." },
] as const;

type Policy = (typeof POLICIES)[number]["value"];

/** The API's limit for a label. */
const MAX_LABEL_LENGTH = 100;

function PlaybackIdRow({
  item,
  canManage,
  onRevoke,
}: {
  item: PlaybackIdItem;
  canManage: boolean;
  onRevoke: () => void;
}) {
  const { copy } = useCopy();
  const note = item.default ? "Default" : item.label;
  return (
    <li className="flex items-center gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <code className="truncate font-mono text-sm">{item.id}</code>
        <span className="flex items-center gap-2 text-xs">
          <Badge variant={item.policy === "signed" ? "default" : "outline"}>
            {item.policy === "public" ? "Public" : "Signed"}
          </Badge>
          {note ? <span className="text-muted-foreground truncate">{note}</span> : null}
        </span>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon-sm" className="text-quaternary" aria-label={`Actions for ${item.id}`} />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem
            onClick={() => {
              void copy(item.id);
            }}
          >
            <Copy />
            Copy ID
          </DropdownMenuItem>
          {canManage && !item.default ? (
            <DropdownMenuItem variant="destructive" onClick={onRevoke}>
              <Ban />
              Revoke
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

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
        <DialogIconHeader icon={KeyRound}>
          <DialogTitle>Add a playback ID</DialogTitle>
          <DialogDescription>Play the same video under another ID, with its own policy.</DialogDescription>
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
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
            className="grid-cols-2"
            value={policy}
            options={POLICIES}
            onChange={setPolicy}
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
              Add ID
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface PlaybackIdsCardProps {
  videoId: string;
  /** Adding and revoking IDs needs an owner or admin (or the member who uploaded the video, in the API). */
  canManage: boolean;
}

/** The video's playback IDs, each with its own policy (MKT-30). */
export function PlaybackIdsCard({ videoId, canManage }: PlaybackIdsCardProps) {
  const { id: orgId } = useActiveOrg();
  const ids = useQuery(playbackIdsQueryOptions(orgId, videoId));
  const revoke = useRevokePlaybackId(videoId);
  const [adding, setAdding] = useState(false);
  const [revoking, setRevoking] = useState<PlaybackIdItem | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Playback IDs</CardTitle>
        <CardDescription>
          Each ID has its own policy. Revoke one to break links that use it. The default follows the video&apos;s
          visibility.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {ids.isPending ? <Skeleton className="h-16 w-full" /> : null}
        {ids.isError ? (
          <ErrorState
            title="Could not load the playback IDs"
            error={ids.error}
            onRetry={() => {
              void ids.refetch();
            }}
          />
        ) : null}
        {ids.data ? (
          <ul className="divide-y" aria-label="Playback IDs">
            {ids.data.map((item) => (
              <PlaybackIdRow
                key={item.id}
                item={item}
                canManage={canManage}
                onRevoke={() => {
                  setRevoking(item);
                }}
              />
            ))}
          </ul>
        ) : null}
        {canManage ? (
          <Button
            variant="outline"
            onClick={() => {
              setAdding(true);
            }}
          >
            <Plus />
            Add playback ID
          </Button>
        ) : null}
      </CardContent>
      <AddPlaybackIdDialog videoId={videoId} open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        icon={Ban}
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
    </Card>
  );
}
