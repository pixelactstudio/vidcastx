import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsVertical, Plus } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { Column } from "#app/components/data-table";
import type { Status } from "#app/components/status-badge";
import type { AudioTrack, VideoDetail } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { DataTable } from "#app/components/data-table";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { useActiveOrg } from "#app/features/organizations";
import { useDeleteAudioTrack, useUpdateAudioTrack } from "#app/features/videos/api/video-mutations";
import { audioTracksQueryOptions } from "#app/features/videos/api/video-queries";
import { AddAudioTrackDialog } from "#app/features/videos/components/add-audio-track-dialog";

const ROLE_LABELS: Record<AudioTrack["role"], string> = {
  main: "Main",
  alternate: "Alternate",
  description: "Audio description",
  dub: "Dub",
  commentary: "Commentary",
};

const UNREADY_STATES = {
  waiting: "Waiting",
  preparing: "Preparing",
  failed: "Failed",
} as const satisfies Record<Exclude<AudioTrack["status"], "ready">, Status>;

/** `Main · en`, the line under a track's name. */
function kindOf(track: AudioTrack): string {
  return [ROLE_LABELS[track.role], track.language].filter(Boolean).join(" · ");
}

function TrackState({ track }: { track: AudioTrack }) {
  if (track.status !== "ready") return <StatusBadge status={UNREADY_STATES[track.status]} />;
  return track.isDefault ? "Ready, default" : "Ready";
}

interface TrackMenuProps {
  track: AudioTrack;
  onMakeDefault: (track: AudioTrack) => void;
  onDelete: (track: AudioTrack) => void;
}

function TrackMenu({ track, onMakeDefault, onDelete }: TrackMenuProps) {
  const canDefault = !track.isDefault && track.status === "ready";
  const canDelete = track.source === "upload";
  if (!canDefault && !canDelete) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Settings of the ${track.name} audio`} />}
      >
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canDefault ? (
          <DropdownMenuItem
            onClick={() => {
              onMakeDefault(track);
            }}
          >
            Make default
          </DropdownMenuItem>
        ) : null}
        {canDefault && canDelete ? <DropdownMenuSeparator /> : null}
        {canDelete ? (
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              onDelete(track);
            }}
          >
            Delete
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface AudioTracksProps {
  video: VideoDetail;
  canManage: boolean;
}

/** The audio tracks viewers can pick in the player (TX-30, MKT-09). */
export function AudioTracks({ video, canManage }: AudioTracksProps) {
  const { id: orgId } = useActiveOrg();
  const tracks = useQuery(audioTracksQueryOptions(orgId, video.id));
  const update = useUpdateAudioTrack(video.id);
  const remove = useDeleteAudioTrack(video.id);
  const [deleting, setDeleting] = useState<AudioTrack | null>(null);
  const [adding, setAdding] = useState(false);
  // Only a ready video with a picture and no encryption takes uploaded tracks.
  const canAdd = canManage && video.status === "ready" && video.hasVideo && !video.encrypted;
  const origin = (track: AudioTrack) => {
    if (track.source === "upload") return "Uploaded";
    return video.hasVideo ? "The film" : "The file";
  };
  const menu = (track: AudioTrack) =>
    canManage ? (
      <TrackMenu
        track={track}
        onMakeDefault={(chosen) => {
          update.mutate({ trackId: chosen.id, patch: { isDefault: true } });
        }}
        onDelete={setDeleting}
      />
    ) : null;

  const columns: Column<AudioTrack>[] = [
    {
      key: "track",
      header: "Track",
      className: "w-full max-w-0",
      cell: (track) => (
        <span className="flex min-w-0 flex-col wrap-anywhere">
          <span className="text-foreground font-medium">{track.name}</span>
          <span className="text-muted-foreground">{kindOf(track)}</span>
        </span>
      ),
    },
    { key: "from", header: "Comes from", cell: (track) => <span className="inline-block w-30">{origin(track)}</span> },
    {
      key: "state",
      header: "State",
      cell: (track) => (
        <span className="inline-block w-30">
          <TrackState track={track} />
        </span>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      cell: (track) => <span className="flex w-8 justify-end">{menu(track)}</span>,
    },
  ];

  return (
    <Section
      title="Audio tracks"
      description={
        <span className="max-md:hidden">
          {video.hasVideo ? "Viewers choose one in the player." : "A file with sound only has one track."}
        </span>
      }
      actions={
        canAdd ? (
          <Button
            variant="outline"
            aria-label="Add audio track"
            onClick={() => {
              setAdding(true);
            }}
          >
            <Plus />
            <span>
              Add<span className="max-md:hidden"> audio track</span>
            </span>
          </Button>
        ) : null
      }
    >
      {tracks.isLoadingError ? (
        <ErrorState
          title="The audio tracks could not be loaded"
          description="The server did not answer. Nothing is lost."
          error={tracks.error}
          onRetry={() => {
            void tracks.refetch();
          }}
        />
      ) : null}
      {tracks.data?.length === 0 ? (
        <p className="text-muted-foreground text-sm">The file&apos;s own audio only.</p>
      ) : null}
      {tracks.isPending || (tracks.data && tracks.data.length > 0) ? (
        <DataTable
          label="Audio tracks"
          columns={columns}
          rows={tracks.data ?? []}
          rowKey={(track) => track.id}
          loading={tracks.isPending ? 2 : undefined}
          phone={(track) => (
            <ListRow
              key={track.id}
              title={track.name}
              description={[kindOf(track), track.isDefault ? "Default" : null].filter(Boolean).join(" · ")}
              end={
                <>
                  {track.status === "ready" ? null : <TrackState track={track} />}
                  {menu(track)}
                </>
              }
            />
          )}
        />
      ) : null}
      <AddAudioTrackDialog videoId={video.id} open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete this audio track?"
        description={`“${deleting?.name ?? ""}” leaves the player and its files are deleted. This cannot be undone.`}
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
    </Section>
  );
}
