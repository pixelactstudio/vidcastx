import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Ban } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { PlaybackIdItem } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyButton } from "#app/components/copy-button";
import { ErrorState } from "#app/components/error-state";
import { Spinner } from "#app/components/spinner";
import { useActiveOrg } from "#app/features/organizations";
import { useCreatePlaybackId, useRevokePlaybackId } from "#app/features/videos/api/video-mutations";
import { playbackIdsQueryOptions } from "#app/features/videos/api/video-queries";

const POLICIES = [
  { value: "public", label: "Public" },
  { value: "signed", label: "Signed (token)" },
] as const;

type Policy = (typeof POLICIES)[number]["value"];

function isPolicy(value: string): value is Policy {
  return POLICIES.some((policy) => policy.value === value);
}

function PlaybackIdRow({
  item,
  canManage,
  onRevoke,
}: {
  item: PlaybackIdItem;
  canManage: boolean;
  onRevoke: (item: PlaybackIdItem) => void;
}) {
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <code className="bg-muted truncate px-1.5 py-0.5 font-mono text-sm rounded-md">{item.id}</code>
        <CopyButton value={item.id} label={`Copy ${item.id}`} />
        <Badge variant="outline">{item.policy === "public" ? "Public" : "Signed"}</Badge>
        {item.default ? <Badge variant="secondary">Default</Badge> : null}
      </div>
      {canManage && !item.default ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Revoke ${item.id}`}
          onClick={() => {
            onRevoke(item);
          }}
        >
          Revoke
        </Button>
      ) : null}
    </li>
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
  const create = useCreatePlaybackId(videoId);
  const revoke = useRevokePlaybackId(videoId);
  const [policy, setPolicy] = useState<Policy>("public");
  const [revoking, setRevoking] = useState<PlaybackIdItem | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Playback IDs</CardTitle>
        <CardDescription>
          Play one video under several IDs, each public or signed on its own: for example public on your site and signed
          in an app. The default ID follows the video&apos;s visibility.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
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
              <PlaybackIdRow key={item.id} item={item} canManage={canManage} onRevoke={setRevoking} />
            ))}
          </ul>
        ) : null}
        {canManage ? (
          <div className="flex items-end gap-2">
            <Field className="w-40">
              <FieldLabel htmlFor="new-playback-policy">Policy</FieldLabel>
              <NativeSelect
                id="new-playback-policy"
                className="w-full"
                value={policy}
                onChange={(event) => {
                  const value = event.target.value;
                  if (isPolicy(value)) setPolicy(value);
                }}
              >
                {POLICIES.map((option) => (
                  <NativeSelectOption key={option.value} value={option.value}>
                    {option.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Button
              variant="outline"
              disabled={create.isPending}
              onClick={() => {
                create.mutate(policy);
              }}
            >
              {create.isPending ? <Spinner /> : <Plus />}
              Add playback ID
            </Button>
          </div>
        ) : null}
      </CardContent>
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
