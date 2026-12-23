import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { PlaylistDetail } from "#app/features/playlists/api/playlist-queries";
import type { PlaylistBody } from "#app/features/playlists/validator/playlist-schema";
import { useActiveOrg } from "#app/features/organizations";
import { playlistQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { appendNew } from "#app/features/playlists/utils/playlist-order";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

const playlists = api.api.v1.playlists;

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

/** After a change: keep the playlist the API returned and refresh every list of playlists. */
function useStorePlaylist() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async (playlist?: PlaylistDetail) => {
    if (playlist) queryClient.setQueryData(playlistQueryOptions(orgId, playlist.id).queryKey, playlist);
    await queryClient.invalidateQueries({ queryKey: queryKeys.playlists(orgId) });
  };
}

export function useCreatePlaylist() {
  const store = useStorePlaylist();
  return useMutation({
    mutationFn: async (body: PlaylistBody & { videoIds?: string[] }) => unwrap(await playlists.post(body)),
    onSuccess: async (playlist) => {
      await store(playlist);
    },
    onError: reportFailure("Could not create the playlist"),
  });
}

export function useUpdatePlaylist(playlistId: string) {
  const store = useStorePlaylist();
  return useMutation({
    mutationFn: async (body: Partial<PlaylistBody>) => unwrap(await playlists({ id: playlistId }).patch(body)),
    onSuccess: async (playlist) => {
      toast.success("Playlist saved");
      await store(playlist);
    },
    onError: reportFailure("Could not save the playlist"),
  });
}

export function useDeletePlaylist(playlistId: string) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async () => unwrap(await playlists({ id: playlistId }).delete()),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: playlistQueryOptions(orgId, playlistId).queryKey });
      await queryClient.invalidateQueries({ queryKey: queryKeys.playlists(orgId) });
      toast.success("Playlist deleted");
    },
    onError: reportFailure("Could not delete the playlist"),
  });
}

/** Replaces the playlist's videos, in order: reordering, adding several and removing all go through it. */
export function useSetPlaylistVideos(playlistId: string) {
  const store = useStorePlaylist();
  return useMutation({
    mutationFn: async (videoIds: string[]) => unwrap(await playlists({ id: playlistId }).videos.put({ videoIds })),
    onSuccess: async (playlist) => {
      await store(playlist);
    },
    onError: reportFailure("Could not change the playlist's videos"),
  });
}

/** Moves one video to a position (0 is first); the API shifts the ones in between. */
export function useMovePlaylistVideo(playlistId: string) {
  const store = useStorePlaylist();
  return useMutation({
    mutationFn: async ({ videoId, position }: { videoId: string; position: number }) =>
      unwrap(await playlists({ id: playlistId }).videos({ videoId }).patch({ position })),
    onSuccess: async (playlist) => {
      await store(playlist);
    },
    onError: reportFailure("Could not move the video"),
  });
}

/** Adds several videos to the end of a playlist, in order; the ones it holds already stay where they are. */
export function useAddToPlaylist() {
  const store = useStorePlaylist();
  return useMutation({
    mutationFn: async ({ playlistId, videoIds }: { playlistId: string; videoIds: readonly string[] }) => {
      const playlist = playlists({ id: playlistId });
      const held = unwrap(await playlist.get()).videos.map((video) => video.id);
      return unwrap(await playlist.videos.put({ videoIds: appendNew(held, videoIds) }));
    },
    onSuccess: async (playlist, { videoIds }) => {
      toast.success(
        `Added ${videoIds.length === 1 ? "1 video" : `${String(videoIds.length)} videos`} to ${playlist.title}`,
      );
      await store(playlist);
    },
    onError: reportFailure("Could not add the videos to the playlist"),
  });
}

/** Adds one video to the end of a playlist, or takes it out (the video page's menu). */
export function useTogglePlaylistVideo(videoId: string) {
  const store = useStorePlaylist();
  return useMutation({
    mutationFn: async ({ playlistId, add }: { playlistId: string; add: boolean }) => {
      const item = playlists({ id: playlistId }).videos;
      return add ? unwrap(await item.post({ videoId })) : unwrap(await item({ videoId }).delete());
    },
    onSuccess: async (playlist, { add }) => {
      toast.success(add ? `Added to ${playlist.title}` : `Removed from ${playlist.title}`);
      await store(playlist);
    },
    onError: reportFailure("Could not change the playlist"),
  });
}
