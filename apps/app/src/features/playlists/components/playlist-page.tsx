import type { ComponentProps } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ChevronUpDouble,
  ArrowDown,
  ArrowUp,
  DotsGrid,
  DotsVertical,
  Plus,
  Rows01,
  SearchMd,
  Trash01,
  XClose,
} from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@vidcastx/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import type { PlaylistDetail, PlaylistVideo } from "#app/features/playlists/api/playlist-queries";
import type { PlaylistValues } from "#app/features/playlists/validator/playlist-schema";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { Thumbnail } from "#app/components/thumbnail";
import { env } from "#app/env";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import {
  useAddToPlaylist,
  useDeletePlaylist,
  useMovePlaylistVideo,
  useRemovePlaylistVideo,
  useUpdatePlaylist,
} from "#app/features/playlists/api/playlist-mutations";
import { playlistQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { AddVideosDialog } from "#app/features/playlists/components/add-videos-dialog";
import { VisibilityField } from "#app/features/playlists/components/playlist-form-fields";
import { playlistLinks } from "#app/features/playlists/utils/playlist-links";
import { playlistBody, PlaylistSchema } from "#app/features/playlists/validator/playlist-schema";
import { ApiError, isRefusal } from "#app/lib/api-error";
import { formatDuration } from "#app/lib/format";
import { useIsPhone } from "#app/lib/use-media-query";
function detailsOf({ title, description, visibility }: PlaylistDetail): PlaylistValues {
  return { title, description: description ?? "", visibility };
}
/** The title, description and visibility; "Save" waits until something differs. */
function DetailsForm({ playlist }: { playlist: PlaylistDetail }) {
  const update = useUpdatePlaylist(playlist.id);
  const form = useAppForm({
    // A form nobody has touched follows the playlist; a half-typed one stays when its videos change.
    defaultValues: detailsOf(playlist),
    validators: { onSubmit: PlaylistSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        const saved = await update.mutateAsync(playlistBody(value));
        // What was typed while it was being saved is still to be saved.
        if (formApi.state.values === value) formApi.reset(detailsOf(saved));
      } catch (error) {
        console.error("could not save the playlist", error);
      }
    },
  });
  return (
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
        {(field) => (
          <field.TextField
            label="Description, optional"
            multiline
            className="min-h-33.5"
            placeholder="What is in this playlist?"
          />
        )}
      </form.AppField>
      <form.Field name="visibility">
        {(field) => (
          <VisibilityField
            id="playlist-visibility"
            value={field.state.value}
            onChange={field.handleChange}
            description="A public playlist shows only its public, ready videos."
          />
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.isDirty}>
        {(dirty) => (
          <form.AppForm>
            <form.SubmitButton variant="outline" className="self-start" pendingLabel="Saving..." disabled={!dirty}>
              Save
            </form.SubmitButton>
          </form.AppForm>
        )}
      </form.Subscribe>
    </form>
  );
}
/** Why a public page would not play the video, when it would not. */
function SkippedBadge({ video }: { video: PlaylistVideo }) {
  switch (video.skipped) {
    case "trashed": {
      return <StatusBadge status="Deleted">In the trash</StatusBadge>;
    }
    case "taken_down": {
      return <StatusBadge status="Taken down" />;
    }
    case "not_ready": {
      return <StatusBadge status="Waiting">Not ready</StatusBadge>;
    }
    case "private": {
      return <StatusBadge status="Private">Not public</StatusBadge>;
    }
    case null: {
      return null;
    }
  }
}
interface VideoRowProps {
  video: PlaylistVideo;
  index: number;
  count: number;
  canEdit: boolean;
  busy: boolean;
  /** Another row is dragged over this one: a line shows where it would land. */
  target: "above" | "below" | null;
  dragged: boolean;
  onMove: (to: number) => void;
  onRemove: () => void;
  drag: Pick<ComponentProps<"li">, "onDragStart" | "onDragEnter" | "onDragOver" | "onDrop" | "onDragEnd">;
}
/** One video of the playlist: drag it by its row, or move it from its menu. */
function VideoRow({ video, index, count, canEdit, busy, target, dragged, onMove, onRemove, drag }: VideoRowProps) {
  const phone = useIsPhone();
  return (
    <li
      draggable={canEdit && !busy}
      className={cn(
        "border-border relative flex items-center gap-3 border-b py-3 last:border-b-0",
        dragged && "opacity-50",
        target && "before:bg-brand before:absolute before:inset-x-0 before:h-0.5",
        target === "above" && "before:-top-px",
        target === "below" && "before:-bottom-px",
      )}
      {...(canEdit ? drag : {})}
    >
      {canEdit ? <DotsGrid aria-hidden className="text-icon size-4 shrink-0 cursor-grab max-md:hidden" /> : null}
      <span className="text-muted-foreground w-5 shrink-0 text-right text-sm tabular-nums">{index + 1}</span>
      <Thumbnail url={video.thumbnailUrl} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Link
          to="/videos/$videoId"
          params={{ videoId: video.id }}
          draggable={false}
          className="truncate text-sm font-medium hover:underline max-md:line-clamp-2 max-md:whitespace-normal"
        >
          {video.title}
        </Link>
        <span className="text-muted-foreground text-sm tabular-nums">
          {video.duration === null ? "No length yet" : formatDuration(video.duration)}
        </span>
        {phone && video.skipped ? (
          <span className="mt-0.5 flex">
            <SkippedBadge video={video} />
          </span>
        ) : null}
      </div>
      {phone ? null : <SkippedBadge video={video} />}
      {canEdit ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${video.title}`} />}
          >
            <DotsVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem render={<Link to="/videos/$videoId" params={{ videoId: video.id }} />}>
              <ArrowUpRight />
              Open
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={index === 0 || busy}
              onClick={() => {
                onMove(index - 1);
              }}
            >
              <ArrowUp />
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={index === count - 1 || busy}
              onClick={() => {
                onMove(index + 1);
              }}
            >
              <ArrowDown />
              Move down
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={index === 0 || busy}
              onClick={() => {
                onMove(0);
              }}
            >
              <ChevronUpDouble />
              Move to the top
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={busy} onClick={onRemove}>
              <XClose />
              Remove from the playlist
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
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
    from,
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
function VideosSection({
  playlist,
  canEdit,
  onAdd,
}: {
  playlist: PlaylistDetail;
  canEdit: boolean;
  onAdd: () => void;
}) {
  const moveVideo = useMovePlaylistVideo(playlist.id);
  const removeVideo = useRemovePlaylistVideo(playlist.id);
  const move = (from: number, to: number) => {
    const video = playlist.videos[from];
    if (video) moveVideo.mutate({ videoId: video.id, position: to });
  };
  const drag = useRowDrag(move);
  return (
    <Section
      className="gap-2"
      title="Videos"
      count={playlist.videos.length}
      description={
        canEdit
          ? "They play in this order. The public page skips videos that are not public and ready."
          : "They play in this order."
      }
    >
      {playlist.videos.length === 0 ? (
        <EmptyState
          icon={Rows01}
          title="No videos yet"
          description={
            canEdit ? "Add videos to start the playlist. They play in the order you put them in." : undefined
          }
        >
          {canEdit ? <Button onClick={onAdd}>Add videos</Button> : null}
        </EmptyState>
      ) : null}
      <ol aria-label="Videos in playing order">
        {playlist.videos.map((video, index) => (
          <VideoRow
            key={video.id}
            video={video}
            index={index}
            count={playlist.videos.length}
            canEdit={canEdit}
            busy={moveVideo.isPending || removeVideo.isPending}
            target={drag.target(index)}
            dragged={drag.from === index}
            drag={drag.props(index)}
            onMove={(to) => {
              move(index, to);
            }}
            onRemove={() => {
              removeVideo.mutate(video.id);
            }}
          />
        ))}
      </ol>
    </Section>
  );
}
/** A card beside the videos; on a phone a plain part of the page. */
const SHARE_CARD = "max-md:border-0 max-md:py-0 max-md:shadow-none max-md:*:px-0";
function ShareCard({ playlist }: { playlist: PlaylistDetail }) {
  if (playlist.visibility !== "public") {
    return (
      <Card className={SHARE_CARD}>
        <CardHeader>
          <CardTitle>Share</CardTitle>
          <CardDescription>Make the playlist public to get its page and embed.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const links = playlistLinks(env.VITE_APP_URL, playlist.playbackId, playlist.title);
  return (
    <Card className={SHARE_CARD}>
      <CardHeader>
        <CardTitle>Share</CardTitle>
        <CardDescription>The page and the embed play the videos one after another.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CopyField id="playlist-link" label="Link" value={links.pageUrl} />
        <CopyField id="playlist-embed" label="Embed" value={links.iframe} />
        <a
          href={links.pageUrl}
          target="_blank"
          rel="noreferrer"
          className="text-brand-secondary inline-flex w-fit items-center gap-1 text-sm font-semibold hover:underline"
        >
          View page
          <ArrowUpRight className="size-4" aria-hidden />
        </a>
      </CardContent>
    </Card>
  );
}
function DeleteButton({ playlist }: { playlist: PlaylistDetail }) {
  const remove = useDeletePlaylist(playlist.id);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Trash01 />
        Delete
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete “${playlist.title}”?`}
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
    </>
  );
}
/** One playlist: its videos in order, how to share it, and its details (MKT-25). */
export function PlaylistPage({ playlistId }: { playlistId: string }) {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanEdit();
  const playlist = useQuery(playlistQueryOptions(orgId, playlistId));
  const addVideos = useAddToPlaylist();
  const [adding, setAdding] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const phone = useIsPhone();
  const crumbs = [{ label: "Playlists", to: "/playlists" as const }];
  if (playlist.isPending) {
    return (
      <div role="status" aria-label="Loading the playlist" className="flex flex-col gap-6">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }
  // A refresh that failed leaves the playlist on screen; that it is gone does not.
  if (playlist.isLoadingError || isRefusal(playlist.error)) {
    const notFound = playlist.error instanceof ApiError && playlist.error.status === 404;
    if (!notFound) {
      return (
        <ErrorState
          title="Could not load the playlist"
          error={playlist.error}
          onRetry={() => {
            void playlist.refetch();
          }}
        />
      );
    }
    return (
      <div className="flex flex-col gap-6">
        <PageHeader crumbs={crumbs} title="Playlist not found" />
        <EmptyState
          icon={SearchMd}
          title="There is no playlist at this address"
          description="It was deleted, or it belongs to another organization."
        >
          <Link to="/playlists" className={buttonVariants({ variant: "outline" })}>
            All playlists
          </Link>
        </EmptyState>
      </div>
    );
  }
  const data = playlist.data;
  const badge = <StatusBadge status={data.visibility === "public" ? "Public" : "Private"} />;
  const ids = data.videos.map((video) => video.id);
  const openPicker = () => {
    setAdding(true);
  };
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        crumbs={crumbs}
        title={data.title}
        badges={phone && canEdit ? undefined : badge}
        actions={
          canEdit ? (
            // On a phone the state and the two buttons share one row; deleting is in the details.
            <div className="flex items-center gap-2 max-md:justify-end">
              {phone ? <span className="mr-auto">{badge}</span> : null}
              {phone ? null : <DeleteButton playlist={data} />}
              <Button
                variant="outline"
                className="lg:hidden"
                onClick={() => {
                  setDetailsOpen(true);
                }}
              >
                Details
              </Button>
              {ids.length === 0 ? null : (
                <Button onClick={openPicker}>
                  <Plus />
                  Add videos
                </Button>
              )}
            </div>
          ) : undefined
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <VideosSection playlist={data} canEdit={canEdit} onAdd={openPicker} />
        <div className="flex flex-col gap-6">
          {canEdit ? (
            <Card className="max-lg:hidden">
              <CardHeader>
                <CardTitle>Details</CardTitle>
              </CardHeader>
              <CardContent>
                {/* Under 1024px the card is hidden and the dialog has the form: one at a time, as they share field IDs. */}
                {detailsOpen ? null : <DetailsForm playlist={data} />}
              </CardContent>
            </Card>
          ) : null}
          {!canEdit && data.description ? (
            <Card>
              <CardHeader>
                <CardTitle>About</CardTitle>
                <CardDescription>{data.description}</CardDescription>
              </CardHeader>
            </Card>
          ) : null}
          <ShareCard playlist={data} />
        </div>
      </div>
      {canEdit ? (
        <>
          <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Details</DialogTitle>
              </DialogHeader>
              <DialogBody>
                <DetailsForm playlist={data} />
                {phone ? <DeleteButton playlist={data} /> : null}
              </DialogBody>
            </DialogContent>
          </Dialog>
          <AddVideosDialog
            open={adding}
            onOpenChange={setAdding}
            existing={ids}
            pending={addVideos.isPending}
            onAdd={(videoIds) => {
              addVideos.mutate({ playlistId, videoIds });
            }}
          />
        </>
      ) : null}
    </div>
  );
}
