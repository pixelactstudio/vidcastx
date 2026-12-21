import type { ComponentProps } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ExternalLink, GripVertical, ListVideo, Plus, Trash2, TriangleAlert, X } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import type { PlaylistDetail, PlaylistVideo } from "#app/features/playlists/api/playlist-queries";
import type { PlaylistValues } from "#app/features/playlists/validator/playlist-schema";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { RelativeDate } from "#app/components/relative-date";
import { env } from "#app/env";
import { useActiveOrg } from "#app/features/organizations";
import {
  useDeletePlaylist,
  useSetPlaylistVideos,
  useUpdatePlaylist,
} from "#app/features/playlists/api/playlist-mutations";
import { playlistQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { AddVideosDialog } from "#app/features/playlists/components/add-videos-dialog";
import { PlaylistVisibilityBadge } from "#app/features/playlists/components/playlist-card";
import { VisibilityField } from "#app/features/playlists/components/playlist-form-fields";
import { playlistLinks } from "#app/features/playlists/utils/playlist-links";
import { appendNew, moveItem } from "#app/features/playlists/utils/playlist-order";
import { playlistBody, PlaylistSchema } from "#app/features/playlists/validator/playlist-schema";
import { VideoStatusBadge, VideoThumbnail } from "#app/features/videos";
import { ApiError } from "#app/lib/api-error";
import { formatDuration, formatLength } from "#app/lib/format";
import { usePageCrumbs } from "#app/lib/page-crumbs";

function DetailsCard({ playlist }: { playlist: PlaylistDetail }) {
  const update = useUpdatePlaylist(playlist.id);
  const defaultValues: PlaylistValues = {
    title: playlist.title,
    description: playlist.description ?? "",
    visibility: playlist.visibility,
  };
  const form = useAppForm({
    defaultValues,
    validators: { onSubmit: PlaylistSchema },
    onSubmit: async ({ value }) => {
      try {
        await update.mutateAsync(playlistBody(value));
      } catch (error) {
        console.error("could not save the playlist", error);
      }
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="title">{(field) => <field.TextField label="Title" />}</form.AppField>
          <form.AppField name="description">
            {(field) => <field.TextField label="Description" multiline />}
          </form.AppField>
          <form.Field name="visibility">
            {(field) => (
              <VisibilityField id="playlist-visibility" value={field.state.value} onChange={field.handleChange} />
            )}
          </form.Field>
          <form.AppForm>
            <form.SubmitButton className="self-start" pendingLabel="Saving...">
              Save changes
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </CardContent>
    </Card>
  );
}

function VideoNotes({ video }: { video: PlaylistVideo }) {
  if (video.trashed) return <Badge variant="destructive">In the trash</Badge>;
  if (video.status !== "ready") return <VideoStatusBadge status={video.status} />;
  if (video.visibility !== "public") return <Badge variant="secondary">Not public</Badge>;
  return null;
}

/** Whether a public page would play the video. */
function isShown(video: PlaylistVideo): boolean {
  return !video.trashed && video.status === "ready" && video.visibility === "public";
}

interface VideoRowProps {
  video: PlaylistVideo;
  index: number;
  count: number;
  busy: boolean;
  /** Another row is dragged over this one: a line shows where it would land. */
  target: "above" | "below" | null;
  onMove: (to: number) => void;
  onRemove: () => void;
  drag: Pick<ComponentProps<"li">, "onDragStart" | "onDragEnter" | "onDragOver" | "onDrop" | "onDragEnd">;
}

/** One video of the playlist: drag it by its row, or move it with the menu's keyboard-friendly buttons. */
function VideoRow({ video, index, count, busy, target, onMove, onRemove, drag }: VideoRowProps) {
  return (
    <li
      draggable={!busy}
      className={cn(
        "hover:bg-secondary group relative flex items-center gap-3 border-b px-4 py-3 last:border-b-0",
        target && "before:bg-primary before:absolute before:inset-x-0 before:h-0.5",
        target === "above" && "before:-top-px",
        target === "below" && "before:-bottom-px",
      )}
      {...drag}
    >
      <GripVertical aria-hidden className="text-quaternary size-4 shrink-0 cursor-grab" />
      <span className="text-muted-foreground w-5 text-sm tabular-nums">{index + 1}</span>
      <div className="relative">
        <VideoThumbnail url={video.thumbnailUrl} className="w-22" />
        <span className="bg-media-chip text-media-fg absolute right-1 bottom-1 rounded-xs px-1 font-mono text-[11px] tabular-nums">
          {formatDuration(video.duration)}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          to="/videos/$videoId"
          params={{ videoId: video.id }}
          draggable={false}
          className="truncate text-sm font-medium hover:underline"
        >
          {video.title}
        </Link>
        <span className="text-quaternary truncate font-mono text-xs">{video.id}</span>
      </div>
      <VideoNotes video={video} />
      <div className="flex shrink-0">
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-quaternary opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          aria-label={`Move ${video.title} up`}
          disabled={index === 0 || busy}
          onClick={() => {
            onMove(index - 1);
          }}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-quaternary opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          aria-label={`Move ${video.title} down`}
          disabled={index === count - 1 || busy}
          onClick={() => {
            onMove(index + 1);
          }}
        >
          <ArrowDown />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-quaternary"
          aria-label={`Remove ${video.title} from the playlist`}
          disabled={busy}
          onClick={onRemove}
        >
          <X />
        </Button>
      </div>
    </li>
  );
}

/** Dragging one row over another: which moves, and where it would land. */
function useRowDrag(onMove: (from: number, to: number) => void) {
  const [from, setFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const reset = () => {
    setFrom(null);
    setOver(null);
  };
  return {
    target: (index: number): "above" | "below" | null => {
      if (from === null || over !== index || from === index) return null;
      return index < from ? "above" : "below";
    },
    props: (index: number): VideoRowProps["drag"] => ({
      onDragStart: (event) => {
        event.dataTransfer.effectAllowed = "move";
        setFrom(index);
      },
      onDragEnter: () => {
        setOver(index);
      },
      onDragOver: (event) => {
        if (from !== null) event.preventDefault();
      },
      onDrop: (event) => {
        event.preventDefault();
        if (from !== null && from !== index) onMove(from, index);
        reset();
      },
      onDragEnd: reset,
    }),
  };
}

function VideosCard({ playlist, onAdd }: { playlist: PlaylistDetail; onAdd: () => void }) {
  const setVideos = useSetPlaylistVideos(playlist.id);
  const ids = playlist.videos.map((video) => video.id);
  const move = (from: number, to: number) => {
    setVideos.mutate(moveItem(ids, from, to));
  };
  const drag = useRowDrag(move);
  const hidden = playlist.visibility === "public" ? playlist.videos.filter((video) => !isShown(video)).length : 0;

  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="border-b pb-5">
        <CardTitle>Videos</CardTitle>
        <CardDescription>Drag to change the playing order.</CardDescription>
      </CardHeader>
      {hidden > 0 ? (
        <p className="border-utility-yellow-200 bg-utility-yellow-50 text-utility-yellow-700 flex items-center gap-2 border-b px-4 py-2.5 text-sm font-medium">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          {hidden === 1 ? "1 video is" : `${String(hidden)} videos are`} hidden on the public page and embed. A public
          playlist plays only public, ready videos.
        </p>
      ) : null}
      {playlist.videos.length === 0 ? (
        <EmptyState bare icon={ListVideo} title="No videos yet" description="Add videos to start the playlist.">
          <Button variant="outline" onClick={onAdd}>
            <Plus />
            Add the first video
          </Button>
        </EmptyState>
      ) : (
        <ol aria-label="Videos in playing order">
          {playlist.videos.map((video, index) => (
            <VideoRow
              key={video.id}
              video={video}
              index={index}
              count={ids.length}
              busy={setVideos.isPending}
              target={drag.target(index)}
              drag={drag.props(index)}
              onMove={(to) => {
                move(index, to);
              }}
              onRemove={() => {
                setVideos.mutate(ids.filter((id) => id !== video.id));
              }}
            />
          ))}
        </ol>
      )}
    </Card>
  );
}

function ShareCard({ playlist }: { playlist: PlaylistDetail }) {
  if (playlist.visibility !== "public") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Share</CardTitle>
          <CardDescription>Make the playlist public to get its page and embed.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const links = playlistLinks(env.VITE_APP_URL, playlist.playbackId, playlist.title);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Share</CardTitle>
        <CardDescription>The page and the embed play the videos one after another.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CopyField id="playlist-link" label="Link" value={links.pageUrl} />
        <CopyField id="playlist-embed" label="Embed" value={links.iframe} />
      </CardContent>
    </Card>
  );
}

function DeleteCard({ playlist }: { playlist: PlaylistDetail }) {
  const remove = useDeletePlaylist(playlist.id);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">Delete playlist</CardTitle>
        <CardDescription>
          The playlist, its page and its embed go away. Its videos stay in the library.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          variant="outline"
          className="text-destructive hover:text-destructive"
          onClick={() => {
            setOpen(true);
          }}
        >
          <Trash2 />
          Delete playlist
        </Button>
      </CardContent>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${playlist.title}?`}
        description="The playlist, its page and its embed go away. Its videos stay in the library."
        confirmLabel="Delete playlist"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(undefined, {
            onSuccess: () => {
              setOpen(false);
              void navigate({ to: "/playlists" });
            },
          });
        }}
      />
    </Card>
  );
}

/** One playlist: its videos in order, how to share it, and its details (MKT-25). */
export function PlaylistPage({ playlistId }: { playlistId: string }) {
  const { id: orgId } = useActiveOrg();
  const playlist = useQuery(playlistQueryOptions(orgId, playlistId));
  const setVideos = useSetPlaylistVideos(playlistId);
  const [adding, setAdding] = useState(false);
  usePageCrumbs(playlist.data ? [{ label: "Playlists", to: "/playlists" }, { label: playlist.data.title }] : null);

  if (playlist.isPending) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (playlist.isError) {
    const notFound = playlist.error instanceof ApiError && playlist.error.status === 404;
    return (
      <ErrorState
        title={notFound ? "Playlist not found" : "Could not load the playlist"}
        error={playlist.error}
        onRetry={
          notFound
            ? undefined
            : () => {
                void playlist.refetch();
              }
        }
      />
    );
  }

  const data = playlist.data;
  const ids = data.videos.map((video) => video.id);
  const length = data.videos.reduce((sum, video) => sum + (video.duration ?? 0), 0);
  const openPicker = () => {
    setAdding(true);
  };
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="truncate text-2xl font-semibold tracking-[-0.01em]">{data.title}</h1>
            <PlaylistVisibilityBadge visibility={data.visibility} />
          </div>
          <p className="text-muted-foreground text-base">
            {data.videoCount} {data.videoCount === 1 ? "video" : "videos"}
            {length > 0 ? ` · ${formatLength(length)}` : null} · Updated <RelativeDate value={data.updatedAt} />
          </p>
        </div>
        <div className="flex gap-3">
          {data.visibility === "public" ? (
            <a
              href={playlistLinks(env.VITE_APP_URL, data.playbackId, data.title).pageUrl}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "outline" })}
            >
              <ExternalLink />
              View page
            </a>
          ) : null}
          <Button onClick={openPicker}>
            <Plus />
            Add videos
          </Button>
        </div>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <VideosCard playlist={data} onAdd={openPicker} />
        <div className="flex flex-col gap-6">
          <ShareCard playlist={data} />
          <DetailsCard key={String(data.updatedAt)} playlist={data} />
          <DeleteCard playlist={data} />
        </div>
      </div>
      <AddVideosDialog
        open={adding}
        onOpenChange={setAdding}
        existing={ids}
        pending={setVideos.isPending}
        onAdd={(added) => {
          setVideos.mutate(appendNew(ids, added));
        }}
      />
    </div>
  );
}
