import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsHorizontal, Download01, Edit02, Translate01, Trash01, Upload01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { CaptionTrack } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ErrorState } from "#app/components/error-state";
import { ProgressRing } from "#app/components/progress-ring";
import {
  useDeleteCaptions,
  useDownloadCaptions,
  useUpdateCaptionSettings,
} from "#app/features/videos/api/video-mutations";
import { captionsQueryOptions } from "#app/features/videos/api/video-queries";
import { TrackCode } from "#app/features/videos/components/track-code";
import { TranslateCaptionsDialog } from "#app/features/videos/components/translate-captions-dialog";
import { UploadCaptionsDialog } from "#app/features/videos/components/upload-captions-dialog";

const SOURCE_LABELS = {
  generated: "Auto-generated",
  translated: "AI-translated",
  uploaded: "Uploaded",
} as const;

function trackDetails(track: CaptionTrack): string {
  return [
    SOURCE_LABELS[track.source],
    track.reviewed && "reviewed",
    track.kind === "captions" && "SDH",
    track.forced && "forced",
  ]
    .filter(Boolean)
    .join(" · ");
}

interface TrackMenuProps {
  track: CaptionTrack;
  videoId: string;
  canManage: boolean;
  onEdit?: ((language: string) => void) | undefined;
  onDelete: () => void;
}

/** Everything one track offers: editing, both file formats, how players treat it (CFGO-05), and deleting it. */
function TrackMenu({ track, videoId, canManage, onEdit, onDelete }: TrackMenuProps) {
  const update = useUpdateCaptionSettings(videoId);
  const download = useDownloadCaptions(videoId);
  const change = (patch: Parameters<typeof update.mutate>[0]["patch"]) => {
    update.mutate({ language: track.language, patch });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-quaternary"
            aria-label={`Settings of the ${track.label} captions`}
            disabled={update.isPending}
          />
        }
      >
        <DotsHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canManage && onEdit ? (
          <DropdownMenuItem
            onClick={() => {
              onEdit(track.language);
            }}
          >
            <Edit02 />
            Edit cues
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onClick={() => {
            download.mutate({ language: track.language, format: "vtt" });
          }}
        >
          <Download01 />
          Download WebVTT (.vtt)
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            download.mutate({ language: track.language, format: "srt" });
          }}
        >
          <Download01 />
          Download SubRip (.srt)
        </DropdownMenuItem>
        {canManage ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={track.default}
              onCheckedChange={(checked) => {
                change({ default: checked });
              }}
            >
              Show by default
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={track.kind === "captions"}
              onCheckedChange={(checked) => {
                change({ kind: checked ? "captions" : "subtitles" });
              }}
            >
              Closed captions (SDH)
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={track.forced}
              onCheckedChange={(checked) => {
                change({ forced: checked });
              }}
            >
              Forced (foreign lines only)
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={track.reviewed}
              onCheckedChange={(checked) => {
                change({ reviewed: checked });
              }}
            >
              Reviewed by a person
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash01 />
              Delete track
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface CaptionsCardProps {
  orgId: string;
  videoId: string;
  /** Uploading, translating and deleting need an owner or admin. */
  canManage: boolean;
  /** Translations are running: refresh the list until they are done. */
  translating?: boolean;
  /** Opens the caption editor on a track (owners and admins). */
  onEdit?: (language: string) => void;
}

/** The video's caption tracks, one per language, with uploading and translating. */
export function CaptionsCard({ orgId, videoId, canManage, translating = false, onEdit }: CaptionsCardProps) {
  const captions = useQuery(captionsQueryOptions(orgId, videoId, translating));
  const remove = useDeleteCaptions(videoId);
  const [deleting, setDeleting] = useState<CaptionTrack | null>(null);
  const [dialog, setDialog] = useState<"upload" | "translate" | null>(null);
  const tracks = captions.data?.captions ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Caption tracks</CardTitle>
        <CardDescription>WebVTT, served with the HLS manifest.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {captions.isPending ? <Skeleton className="h-14 w-full" /> : null}
        {captions.isError ? (
          <ErrorState
            title="Could not load the captions"
            error={captions.error}
            onRetry={() => {
              void captions.refetch();
            }}
          />
        ) : null}
        {captions.data && tracks.length === 0 ? (
          <p className="text-muted-foreground text-sm">No caption tracks yet.</p>
        ) : null}
        {tracks.length > 0 ? (
          <ul aria-label="Caption tracks" className="divide-y">
            {tracks.map((track) => (
              <li key={track.language} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <TrackCode code={track.language} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <a className="truncate hover:underline" href={track.url} target="_blank" rel="noreferrer">
                      {track.label}
                    </a>
                    {track.default ? <Badge variant="outline">Default</Badge> : null}
                  </span>
                  <span className="text-muted-foreground truncate text-xs">{trackDetails(track)}</span>
                </div>
                <TrackMenu
                  track={track}
                  videoId={videoId}
                  canManage={canManage}
                  onEdit={onEdit}
                  onDelete={() => {
                    setDeleting(track);
                  }}
                />
              </li>
            ))}
          </ul>
        ) : null}
        {translating ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <ProgressRing />
            Translating…
          </p>
        ) : null}
        {canManage ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => {
                setDialog("upload");
              }}
            >
              <Upload01 />
              Upload .vtt
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              disabled={tracks.length === 0}
              onClick={() => {
                setDialog("translate");
              }}
            >
              <Translate01 />
              Translate
            </Button>
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">
            Only owners and admins can upload, translate or delete captions.
          </p>
        )}
      </CardContent>
      <UploadCaptionsDialog
        videoId={videoId}
        open={dialog === "upload"}
        onOpenChange={(open) => {
          setDialog(open ? "upload" : null);
        }}
      />
      <TranslateCaptionsDialog
        videoId={videoId}
        tracks={tracks}
        open={dialog === "translate"}
        onOpenChange={(open) => {
          setDialog(open ? "translate" : null);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete this caption track?"
        description={`The ${deleting?.label ?? ""} captions stop showing in the player. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate(deleting.language, {
            onSuccess: () => {
              setDeleting(null);
            },
          });
        }}
      />
    </Card>
  );
}
