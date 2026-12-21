import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowLeft, ArrowUp, ListVideo, Plus, Trash2, X } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { PlaylistDetail, PlaylistVideo } from "#app/features/playlists/api/playlist-queries";
import type { PlaylistValues } from "#app/features/playlists/validator/playlist-schema";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
import { env } from "#app/env";
import { useActiveOrg } from "#app/features/organizations";
import {
  useDeletePlaylist,
  useSetPlaylistVideos,
  useUpdatePlaylist,
} from "#app/features/playlists/api/playlist-mutations";
import { playlistQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { AddVideosDialog } from "#app/features/playlists/components/add-videos-dialog";
import { VisibilitySelect } from "#app/features/playlists/components/playlist-form-fields";
import { playlistLinks } from "#app/features/playlists/utils/playlist-links";
import { appendNew, moveItem } from "#app/features/playlists/utils/playlist-order";
import { playlistBody, PlaylistSchema } from "#app/features/playlists/validator/playlist-schema";
import { VideoThumbnail } from "#app/features/videos";
import { ApiError } from "#app/lib/api-error";
import { formatDuration } from "#app/lib/format";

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
              <VisibilitySelect id="playlist-visibility" value={field.state.value} onChange={field.handleChange} />
            )}
          </form.Field>
          <form.AppForm>
            <form.SubmitButton className="self-start" pendingLabel="Saving...">
              Save
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </CardContent>
    </Card>
  );
}

function VideoNotes({ video }: { video: PlaylistVideo }) {
  if (video.trashed) return <Badge variant="destructive">In the trash</Badge>;
  if (video.status !== "ready") return <Badge variant="secondary">Not ready</Badge>;
  if (video.visibility !== "public") return <Badge variant="secondary">Not public</Badge>;
  return null;
}

function VideosCard({ playlist }: { playlist: PlaylistDetail }) {
  const setVideos = useSetPlaylistVideos(playlist.id);
  const [adding, setAdding] = useState(false);
  const ids = playlist.videos.map((video) => video.id);
  const save = (next: string[]) => {
    setVideos.mutate(next);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Videos</CardTitle>
          <CardDescription>
            They play in this order. A public page skips videos that are not public and ready.
          </CardDescription>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setAdding(true);
          }}
        >
          <Plus />
          Add videos
        </Button>
      </CardHeader>
      <CardContent>
        {playlist.videos.length === 0 ? (
          <EmptyState icon={ListVideo} title="No videos yet" description="Add videos to start the playlist." />
        ) : (
          <ol className="flex flex-col border rounded-lg" aria-label="Videos in playing order">
            {playlist.videos.map((video, index) => (
              <li key={video.id} className="flex items-center gap-3 border-b p-2 last:border-b-0">
                <span className="text-muted-foreground w-6 text-right text-sm tabular-nums">{index + 1}</span>
                <VideoThumbnail url={video.thumbnailUrl} className="w-24" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Link
                    to="/videos/$videoId"
                    params={{ videoId: video.id }}
                    className="truncate text-sm font-medium underline-offset-4 hover:underline"
                  >
                    {video.title}
                  </Link>
                  <span className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground tabular-nums">{formatDuration(video.duration)}</span>
                    <VideoNotes video={video} />
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${video.title} up`}
                  disabled={index === 0 || setVideos.isPending}
                  onClick={() => {
                    save(moveItem(ids, index, index - 1));
                  }}
                >
                  <ArrowUp />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${video.title} down`}
                  disabled={index === ids.length - 1 || setVideos.isPending}
                  onClick={() => {
                    save(moveItem(ids, index, index + 1));
                  }}
                >
                  <ArrowDown />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${video.title} from the playlist`}
                  disabled={setVideos.isPending}
                  onClick={() => {
                    save(ids.filter((id) => id !== video.id));
                  }}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
      <AddVideosDialog
        open={adding}
        onOpenChange={setAdding}
        existing={ids}
        pending={setVideos.isPending}
        onAdd={(added) => {
          save(appendNew(ids, added));
        }}
      />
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

function DeleteButton({ playlist }: { playlist: PlaylistDetail }) {
  const remove = useDeletePlaylist(playlist.id);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Trash2 />
        Delete
      </Button>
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
    </>
  );
}

/** One playlist: its details, its videos in order, and how to share it (MKT-25). */
export function PlaylistPage({ playlistId }: { playlistId: string }) {
  const { id: orgId } = useActiveOrg();
  const playlist = useQuery(playlistQueryOptions(orgId, playlistId));

  const back = (
    <Link to="/playlists" className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm">
      <ArrowLeft className="size-3.5" />
      Playlists
    </Link>
  );

  if (playlist.isPending) return <Skeleton className="h-64 w-full" />;
  if (playlist.isError) {
    const notFound = playlist.error instanceof ApiError && playlist.error.status === 404;
    return (
      <div className="flex flex-col gap-4">
        {back}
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
      </div>
    );
  }

  const data = playlist.data;
  return (
    <div className="flex flex-col gap-4">
      {back}
      <PageHeader
        title={data.title}
        description={`${String(data.videoCount)} ${data.videoCount === 1 ? "video" : "videos"}`}
        actions={<DeleteButton playlist={data} />}
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <VideosCard playlist={data} />
        <div className="flex flex-col gap-4">
          <DetailsCard key={String(data.updatedAt)} playlist={data} />
          <ShareCard playlist={data} />
        </div>
      </div>
    </div>
  );
}
