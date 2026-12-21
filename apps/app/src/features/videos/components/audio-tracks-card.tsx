import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MoreHorizontal, Plus, Star, Trash2 } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AudioTrack } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ErrorState } from "#app/components/error-state";
import { useActiveOrg } from "#app/features/organizations";
import { useDeleteAudioTrack, useUpdateAudioTrack } from "#app/features/videos/api/video-mutations";
import { audioTracksQueryOptions } from "#app/features/videos/api/video-queries";
import { AddAudioTrackDialog } from "#app/features/videos/components/add-audio-track-dialog";
import { TrackCode } from "#app/features/videos/components/track-code";
import { formatDate } from "#app/lib/format";

const ROLE_LABELS: Record<AudioTrack["role"], string> = {
  main: "Main",
  alternate: "Alternate",
  description: "Audio description",
  dub: "Dub",
  commentary: "Commentary",
};

const STATUS_LABELS: Record<AudioTrack["status"], string> = {
  waiting: "Waiting for its file",
  preparing: "Preparing",
  ready: "Ready",
  failed: "Failed",
};

interface AudioTrackRowProps {
  track: AudioTrack;
  canManage: boolean;
  onMakeDefault: () => void;
  onDelete: () => void;
}

function AudioTrackRow({ track, canManage, onMakeDefault, onDelete }: AudioTrackRowProps) {
  const canDefault = !track.isDefault && track.status === "ready";
  const canDelete = track.source === "upload";
  const origin = track.source === "source" ? "in the file" : `uploaded ${formatDate(track.createdAt)}`;
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <TrackCode code={track.role === "description" ? "ad" : (track.language ?? "—")} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{track.name}</span>
          {track.isDefault ? <Badge variant="outline">Default</Badge> : null}
          {track.status === "ready" ? null : (
            <Badge variant={track.status === "failed" ? "destructive" : "outline"}>{STATUS_LABELS[track.status]}</Badge>
          )}
        </span>
        <span className="text-muted-foreground truncate text-xs">
          {[ROLE_LABELS[track.role], track.language, origin].filter(Boolean).join(" · ")}
        </span>
      </div>
      {canManage && (canDefault || canDelete) ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-quaternary"
                aria-label={`Settings of the ${track.name} audio`}
              />
            }
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            {canDefault ? (
              <DropdownMenuItem onClick={onMakeDefault}>
                <Star />
                Play by default
              </DropdownMenuItem>
            ) : null}
            {canDelete ? (
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash2 />
                Delete track
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );
}

interface AudioTracksCardProps {
  videoId: string;
  /** Only a ready video with a picture and no encryption takes uploaded tracks. */
  canAddTracks: boolean;
  canManage: boolean;
}

/** The audio tracks viewers can pick in the player (TX-30, MKT-09). */
export function AudioTracksCard({ videoId, canAddTracks, canManage }: AudioTracksCardProps) {
  const { id: orgId } = useActiveOrg();
  const tracks = useQuery(audioTracksQueryOptions(orgId, videoId));
  const update = useUpdateAudioTrack(videoId);
  const remove = useDeleteAudioTrack(videoId);
  const [deleting, setDeleting] = useState<AudioTrack | null>(null);
  const [adding, setAdding] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Audio tracks</CardTitle>
        <CardDescription>Alternate languages and descriptive audio.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {tracks.isPending ? <Skeleton className="h-14 w-full" /> : null}
        {tracks.isError ? (
          <ErrorState
            title="Could not load the audio tracks"
            error={tracks.error}
            onRetry={() => {
              void tracks.refetch();
            }}
          />
        ) : null}
        {tracks.data?.length === 0 ? (
          <p className="text-muted-foreground text-sm">The file&apos;s own audio only.</p>
        ) : null}
        {tracks.data && tracks.data.length > 0 ? (
          <ul className="divide-y" aria-label="Audio tracks">
            {tracks.data.map((track) => (
              <AudioTrackRow
                key={track.id}
                track={track}
                canManage={canManage}
                onMakeDefault={() => {
                  update.mutate({ trackId: track.id, patch: { isDefault: true } });
                }}
                onDelete={() => {
                  setDeleting(track);
                }}
              />
            ))}
          </ul>
        ) : null}
        {canManage && canAddTracks ? (
          <Button
            variant="outline"
            onClick={() => {
              setAdding(true);
            }}
          >
            <Plus />
            Add audio track
          </Button>
        ) : null}
      </CardContent>
      <AddAudioTrackDialog videoId={videoId} open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete this audio track?"
        description={`${deleting?.name ?? "The track"} stops being offered in the player. This cannot be undone.`}
        confirmLabel="Delete track"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null);
            },
          });
        }}
      />
    </Card>
  );
}
