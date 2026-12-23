import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  AddPlaylistVideoBody,
  CreatePlaylistBody,
  ErrorResponse,
  MovePlaylistVideoBody,
  PlaylistDetail,
  PlaylistIdParam,
  PlaylistListQuery,
  PlaylistListResponse,
  PlaylistVideoParam,
  PublicPlaylistParams,
  PublicPlaylistResponse,
  SetPlaylistVideosBody,
  UpdatePlaylistBody,
} from "./model";
import { canEditPlaylist, EDIT_PLAYLIST_FORBIDDEN, PlaylistService } from "./service";

const DeleteResponse = PlaylistIdParam;

const playlistItemController = new Elysia({ prefix: "/:id", name: "playlist-item-controller" })
  .use(accessControl)
  .guard({ principal: true, params: PlaylistIdParam })
  .resolve(async function loadPlaylist({ params, principal, status }) {
    const playlist = await PlaylistService.inOrg(params.id, principal.orgId);
    if (!playlist) return status(404, { error: "Playlist not found" });
    return { playlist, editable: canEditPlaylist(principal, playlist) };
  })

  .get(
    "/",
    async function getPlaylist({ playlist, principal }) {
      return PlaylistService.detail(playlist, principal);
    },
    {
      detail: operation("Playlists", "Get a playlist", {
        description:
          "The playlist with its videos in playing order. Trashed videos stay listed (`trashed: true`). Someone limited to some folders gets the videos of those folders only, and changes only their order.",
      }),
      response: { 200: PlaylistDetail, 404: ErrorResponse },
    },
  )

  .patch(
    "/",
    async function updatePlaylist({ playlist, principal, editable, body, status }) {
      if (!editable) return status(403, { error: EDIT_PLAYLIST_FORBIDDEN });
      return PlaylistService.detail(await PlaylistService.update(playlist, body), principal);
    },
    {
      detail: operation("Playlists", "Update a playlist", {
        description:
          "Changes its title, description or visibility. A `public` playlist's page and embed work for anyone at its `playbackId`, and show only its public, ready videos.",
      }),
      body: UpdatePlaylistBody,
      response: { 200: PlaylistDetail, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/",
    async function deletePlaylist({ playlist, editable, status }) {
      if (!editable) return status(403, { error: EDIT_PLAYLIST_FORBIDDEN });
      await PlaylistService.remove(playlist);
      return { id: playlist.id };
    },
    {
      detail: operation("Playlists", "Delete a playlist", { description: "Deletes the playlist, not its videos." }),
      response: { 200: DeleteResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .put(
    "/videos",
    async function setPlaylistVideos({ playlist, principal, editable, body, status }) {
      if (!editable) return status(403, { error: EDIT_PLAYLIST_FORBIDDEN });
      const result = await PlaylistService.setVideos(playlist, body.videoIds, principal);
      if (!result.ok) return status(result.code, { error: result.error });
      return PlaylistService.detail(playlist, principal);
    },
    {
      detail: operation("Playlists", "Set a playlist's videos", {
        description:
          "Replaces the playlist's videos with `videoIds`, in that order: use it to reorder. Each video once, at most 500, all of the organization and outside the trash.",
      }),
      body: SetPlaylistVideosBody,
      response: { 200: PlaylistDetail, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/videos",
    async function addPlaylistVideo({ playlist, principal, editable, body, status }) {
      if (!editable) return status(403, { error: EDIT_PLAYLIST_FORBIDDEN });
      const result = await PlaylistService.addVideo(playlist, body.videoId, body.position, principal);
      if (!result.ok) return status(result.code, { error: result.error });
      return PlaylistService.detail(playlist, principal);
    },
    {
      detail: operation("Playlists", "Add a video to a playlist", {
        description:
          "Inserts the video at `position` (the end by default). A video already in the playlist stays where it is.",
      }),
      body: AddPlaylistVideoBody,
      response: { 200: PlaylistDetail, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );

/** `/playlists/:id/videos/:videoId`: one video's place in a playlist. */
const playlistVideoController = new Elysia({ prefix: "/:id/videos/:videoId", name: "playlist-video-controller" })
  .use(accessControl)
  .guard({ principal: true, params: PlaylistVideoParam })
  .resolve(async function loadPlaylistOfVideo({ params, principal, status }) {
    const playlist = await PlaylistService.inOrg(params.id, principal.orgId);
    if (!playlist) return status(404, { error: "Playlist not found" });
    return { playlist, editable: canEditPlaylist(principal, playlist) };
  })

  .patch(
    "/",
    async function movePlaylistVideo({ playlist, principal, editable, params, body, status }) {
      if (!editable) return status(403, { error: EDIT_PLAYLIST_FORBIDDEN });
      if (!(await PlaylistService.moveVideo(playlist, params.videoId, body.position, principal))) {
        return status(404, { error: "The video is not in this playlist" });
      }
      return PlaylistService.detail(playlist, principal);
    },
    {
      detail: operation("Playlists", "Move a video in a playlist", {
        description: "Puts the video at `position`; the ones between its old and new place shift by one.",
      }),
      body: MovePlaylistVideoBody,
      response: { 200: PlaylistDetail, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/",
    async function removePlaylistVideo({ playlist, principal, editable, params, status }) {
      if (!editable) return status(403, { error: EDIT_PLAYLIST_FORBIDDEN });
      if (!(await PlaylistService.removeVideo(playlist, params.videoId, principal))) {
        return status(404, { error: "The video is not in this playlist" });
      }
      return PlaylistService.detail(playlist, principal);
    },
    {
      detail: operation("Playlists", "Remove a video from a playlist"),
      response: { 200: PlaylistDetail, 403: ErrorResponse, 404: ErrorResponse },
    },
  );

/**
 * Playlists (MKT-25): ordered lists of the organization's videos. Any member makes one; its maker,
 * owners, admins and API keys change it.
 */
export const playlistController = new Elysia({ prefix: "/playlists", name: "playlist-controller" })
  .use(accessControl)
  .guard({ principal: true })

  .get(
    "/",
    async function listPlaylists({ principal, query }) {
      return { playlists: await PlaylistService.list(principal, query.videoId) };
    },
    {
      detail: operation("Playlists", "List playlists", {
        description: "The organization's playlists, newest first (at most 500).",
      }),
      query: PlaylistListQuery,
      response: { 200: PlaylistListResponse },
    },
  )

  .post(
    "/",
    async function createPlaylist({ principal, body, status }) {
      const result = await PlaylistService.create(principal, body);
      if (!result.ok) return status(result.code, { error: result.error });
      return PlaylistService.detail(result.value, principal);
    },
    {
      detail: operation("Playlists", "Create a playlist", {
        description: "A new playlist, `private` unless `visibility` says otherwise, with `videoIds` in order.",
      }),
      body: CreatePlaylistBody,
      response: { 200: PlaylistDetail, 400: ErrorResponse, 404: ErrorResponse },
    },
  )

  .use(playlistItemController)
  .use(playlistVideoController);

/** A public playlist's page and embed read this; anyone may, from any site. */
export const publicPlaylistController = new Elysia({
  prefix: "/playback/playlists",
  name: "public-playlist-controller",
})
  .onTransform(function publicPlaylistCors({ set }) {
    // Like playback: any site may read it, never with credentials.
    set.headers["access-control-allow-origin"] = "*";
    delete set.headers["access-control-allow-credentials"];
    delete set.headers.vary;
  })
  .get(
    "/:playbackId",
    async function getPublicPlaylist({ params, set, status }) {
      const playlist = await PlaylistService.publicPlaylist(params.playbackId);
      if (!playlist) return status(404, { error: "Playlist not found" });
      set.headers["cache-control"] = "public, max-age=60";
      return playlist;
    },
    {
      params: PublicPlaylistParams,
      detail: operation("Playlists", "Get a public playlist", {
        auth: "public",
        description:
          "What a playlist's page and embed show: its title and its public, ready videos in order, each with the `playbackId` to play it (`GET /v1/playback/:playbackId`). Private playlists answer 404.",
      }),
      response: { 200: PublicPlaylistResponse, 404: ErrorResponse },
    },
  );
