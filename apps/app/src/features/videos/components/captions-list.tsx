import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsVertical, Download01, MessageTextSquare01, Translate01, Upload01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { Column } from "#app/components/data-table";
import type { CaptionTrack } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { Notice } from "#app/components/notice";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { useActiveOrg } from "#app/features/organizations";
import {
  useDeleteCaptions,
  useDownloadCaptions,
  useUpdateCaptionSettings,
} from "#app/features/videos/api/video-mutations";
import { captionsQueryOptions } from "#app/features/videos/api/video-queries";
import { TranslateCaptionsDialog } from "#app/features/videos/components/translate-captions-dialog";
import { UploadCaptionsDialog } from "#app/features/videos/components/upload-captions-dialog";
import { languageName } from "#app/features/videos/utils/ai-status";

const MADE_BY = { generated: "AI", translated: "Translated", uploaded: "Uploaded" } as const;

/** How many tracks show before "Show all". */
const FIRST_TRACKS = 10;

const NUMBER_WORDS = ["", "", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

function flags(track: CaptionTrack): (string | false)[] {
  return [track.default && "Shown by default", track.kind === "captions" && "SDH", track.forced && "Forced"];
}

function line(parts: (string | false)[]): string {
  return parts.filter(Boolean).join(" · ");
}

interface TrackActionsProps {
  track: CaptionTrack;
  videoId: string;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

/** Everything one track offers: editing, both file formats, how players treat it (CFGO-05), and deleting it. */
function TrackActions({ track, videoId, canManage, onEdit, onDelete }: TrackActionsProps) {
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
            className="pointer-coarse:size-11"
            aria-label={canManage ? `Settings of the ${track.label} captions` : `Download the ${track.label} captions`}
            disabled={update.isPending}
          />
        }
      >
        {canManage ? <DotsVertical /> : <Download01 />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="md:min-w-56">
        {canManage ? <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem> : null}
        <DropdownMenuItem
          onClick={() => {
            download.mutate({ language: track.language, format: "vtt" });
          }}
        >
          Download WebVTT
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            download.mutate({ language: track.language, format: "srt" });
          }}
        >
          Download SubRip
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
              Delete
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TranslatingNotice({ languages }: { languages: string[] }) {
  const names = languages.map((language) => languageName(language));
  const [first] = names;
  if (!first) return null;
  const list = new Intl.ListFormat("en-GB").format(names);
  const one = names.length === 1;
  const title = one
    ? `${first} is being translated`
    : `${NUMBER_WORDS[names.length] ?? String(names.length)} languages are being translated`;
  return (
    <Notice title={title}>
      {list} {one ? "appears here when it is done." : "appear here when they are done."}
    </Notice>
  );
}

interface CaptionsListProps {
  videoId: string;
  /** Uploading, translating, correcting and deleting need an owner or admin. */
  canManage: boolean;
  /** The languages being translated; the list is asked again until they are here. */
  translating?: string[];
  /** False where the server has no AI to translate with. */
  canTranslate?: boolean;
  /** Opens the caption editor on a track. */
  onEdit: (language: string) => void;
}

function reviewState(track: CaptionTrack) {
  return track.reviewed ? "Reviewed" : <StatusBadge status="Not reviewed" />;
}

/** The video's caption tracks, one per language, with uploading and translating. */
export function CaptionsList(props: CaptionsListProps) {
  const { videoId, canManage, translating = [], canTranslate = true, onEdit } = props;
  const { id: orgId } = useActiveOrg();
  const captions = useQuery(captionsQueryOptions(orgId, videoId, translating.length > 0));
  const remove = useDeleteCaptions(videoId);
  const [deleting, setDeleting] = useState<CaptionTrack | null>(null);
  const [dialog, setDialog] = useState<"upload" | "translate" | null>(null);
  const [all, setAll] = useState(false);
  const tracks = captions.data?.captions ?? [];
  const rows = all ? tracks : tracks.slice(0, FIRST_TRACKS);

  const actions = (track: CaptionTrack) => (
    <TrackActions
      track={track}
      videoId={videoId}
      canManage={canManage}
      onEdit={() => {
        onEdit(track.language);
      }}
      onDelete={() => {
        setDeleting(track);
      }}
    />
  );
  const columns: Column<CaptionTrack>[] = [
    {
      key: "language",
      header: "Language",
      className: "w-full max-w-0",
      cell: (track) => (
        <span className="flex min-w-0 flex-col">
          <span className="text-foreground truncate font-medium">{track.label}</span>
          <span className="text-muted-foreground truncate">{line([track.language, ...flags(track)])}</span>
        </span>
      ),
    },
    // The fixed widths are on the content: the language column takes the rest and would squeeze a cell.
    {
      key: "source",
      header: "Made by",
      cell: (track) => <span className="inline-block w-28">{MADE_BY[track.source]}</span>,
    },
    {
      key: "review",
      header: "Review",
      cell: (track) => <span className="inline-block w-30">{reviewState(track)}</span>,
    },
    ...(canManage
      ? [
          {
            key: "open",
            header: <span className="sr-only">Check</span>,
            cell: (track: CaptionTrack) =>
              track.reviewed ? null : (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Review the ${track.label} captions`}
                  onClick={() => {
                    onEdit(track.language);
                  }}
                >
                  Review
                </Button>
              ),
          },
        ]
      : []),
    { key: "actions", header: <span className="sr-only">Actions</span>, className: "text-right", cell: actions },
  ];

  return (
    <Section
      title={
        // One piece, so the count stays beside the word on a phone too, where the buttons take the far end.
        <span>
          Captions
          {tracks.length > 0 ? <span className="text-muted-foreground ml-2 font-normal">{tracks.length}</span> : null}
        </span>
      }
      actions={
        canManage && (tracks.length > 0 || captions.isLoadingError) ? (
          <>
            {canTranslate ? (
              <Button
                variant="outline"
                className="max-md:[&_svg]:hidden"
                onClick={() => {
                  setDialog("translate");
                }}
              >
                <Translate01 />
                Translate
              </Button>
            ) : null}
            <Button
              variant="outline"
              className="max-md:[&_svg]:hidden"
              onClick={() => {
                setDialog("upload");
              }}
            >
              <Upload01 />
              Upload
            </Button>
          </>
        ) : null
      }
    >
      <TranslatingNotice languages={translating} />
      {captions.isLoadingError ? (
        <ErrorState
          title="The captions could not be loaded"
          description="The server did not answer. Nothing is lost."
          error={captions.error}
          onRetry={() => {
            void captions.refetch();
          }}
        />
      ) : null}
      {captions.data && tracks.length === 0 ? (
        <EmptyState
          icon={MessageTextSquare01}
          title="No captions yet"
          description="People who can’t hear the film, or watch it without sound, need them."
        >
          {canManage ? (
            <Button
              onClick={() => {
                setDialog("upload");
              }}
            >
              Upload captions
            </Button>
          ) : null}
        </EmptyState>
      ) : null}
      {captions.isPending || tracks.length > 0 ? (
        <DataTable
          label="Caption tracks"
          columns={columns}
          rows={rows}
          rowKey={(track) => track.language}
          loading={captions.isPending ? 3 : undefined}
          phone={(track) => (
            <ListRow
              key={track.language}
              title={track.label}
              description={line([track.language, MADE_BY[track.source], ...flags(track)])}
              end={
                <>
                  {track.reviewed ? null : <StatusBadge status="Not reviewed" />}
                  {actions(track)}
                </>
              }
            />
          )}
        />
      ) : null}
      {tracks.length > FIRST_TRACKS && !all ? (
        <Button
          variant="outline"
          className="self-center"
          onClick={() => {
            setAll(true);
          }}
        >
          Show all {tracks.length} languages
        </Button>
      ) : null}
      {canManage || tracks.length === 0 ? null : (
        <p className="text-muted-foreground text-sm">
          Only owners and admins can upload, translate, correct or delete captions.
        </p>
      )}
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
        title="Delete these captions?"
        description={`The ${deleting?.label ?? ""} captions no longer show in the player. This cannot be undone.`}
        confirmLabel="Delete captions"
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
    </Section>
  );
}
