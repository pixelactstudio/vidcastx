import { Elysia, t } from "elysia";

import type { Playable } from "./service";
import { PlaybackService } from "./service";

const HLS_CONTENT_TYPE = "application/vnd.apple.mpegurl";

const PlaybackParams = t.Object({ playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }) });
const RenditionParams = t.Object({ playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }), rendition: t.String() });
const PlaybackQuery = t.Object({ token: t.Optional(t.String()) });
const ErrorResponse = t.Object({ error: t.String() });

// Explicit allowlist: nothing from the video row reaches a public page by default.
const PlaybackMetadataResponse = t.Object({
  playbackId: t.String(),
  title: t.String(),
  description: t.Nullable(t.String()),
  status: t.Literal("ready"),
  duration: t.Nullable(t.Number({ description: "Duration in seconds" })),
  resolution: t.Nullable(t.String()),
  aspectRatio: t.Nullable(t.String()),
  posterUrl: t.Nullable(t.String({ description: "Poster image URL (carries the token for signed videos)" })),
  previewUrl: t.Nullable(t.String({ description: "Hover preview URL (carries the token for signed videos)" })),
  playbackUrl: t.Nullable(t.String({ description: "HLS master playlist URL (carries the token for signed videos)" })),
  createdAt: t.Date(),
  chapters: t.Optional(t.Array(t.Object({ start: t.Number(), title: t.String() }))),
  captions: t.Optional(t.Array(t.Object({ language: t.String(), label: t.String(), url: t.String() }))),
});

type Headers = Record<string, string | number>;

/**
 * Cache rules: anything for a `signed` video is never stored (it is only
 * valid as long as the token). Public masters hold no secrets and may be
 * shared-cached briefly; responses carrying presigned URLs stay private.
 */
function cacheControl(playable: Playable, kind: "master" | "presigned"): string {
  if (playable.policy === "signed") return "private, no-store";
  return kind === "master" ? "public, max-age=60" : "private, max-age=60";
}

/**
 * Players on any site may load playback, so these routes answer with
 * `Access-Control-Allow-Origin: *` (and therefore never with credentials),
 * overriding the app-wide CORS policy.
 */
function allowAnyOrigin(headers: Headers): void {
  headers["access-control-allow-origin"] = "*";
  delete headers["access-control-allow-credentials"];
  delete headers.vary;
}

/**
 * Public playback (no session): HLS playlists rewritten to API and presigned
 * storage URLs, plus redirects to the poster and hover preview.
 * `signed` videos require `?token=` (see `POST /v1/videos/:id/playback-token`).
 */
export const playbackController = new Elysia({ prefix: "/playback", name: "playback-controller" })
  .onTransform(function playbackCors({ set }) {
    allowAnyOrigin(set.headers);
  })
  .get(
    "/:playbackId",
    async function getPlaybackMetadata({ params, query, set, status }) {
      const access = await PlaybackService.authorize(params.playbackId, query.token);
      if (!access.ok) return status(access.code, { error: access.error });

      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return PlaybackService.metadata(access.playable, access.token);
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      response: { 200: PlaybackMetadataResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )
  .get(
    "/:playbackId/master.m3u8",
    async function getMasterPlaylist({ params, query, set, status }) {
      const access = await PlaybackService.authorize(params.playbackId, query.token);
      if (!access.ok) return status(access.code, { error: access.error });

      const body = await PlaybackService.masterPlaylist(access.playable, access.token);
      if (body === null) return status(404, { error: "Playback not found" });
      set.headers["content-type"] = HLS_CONTENT_TYPE;
      set.headers["cache-control"] = cacheControl(access.playable, "master");
      return body;
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      response: { 200: t.String(), 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )
  .get(
    "/:playbackId/thumbnail.jpg",
    async function getThumbnail({ params, query, set, status, redirect }) {
      const access = await PlaybackService.authorize(params.playbackId, query.token);
      if (!access.ok) return status(access.code, { error: access.error });

      const url = await PlaybackService.assetUrl(access.playable, "thumbnail");
      if (!url) return status(404, { error: "Thumbnail not found" });
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return redirect(url, 302);
    },
    { params: PlaybackParams, query: PlaybackQuery },
  )
  .get(
    "/:playbackId/preview.webm",
    async function getPreview({ params, query, set, status, redirect }) {
      const access = await PlaybackService.authorize(params.playbackId, query.token);
      if (!access.ok) return status(access.code, { error: access.error });

      const url = await PlaybackService.assetUrl(access.playable, "preview_gif");
      if (!url) return status(404, { error: "Preview not found" });
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return redirect(url, 302);
    },
    { params: PlaybackParams, query: PlaybackQuery },
  )
  .get(
    "/:playbackId/:rendition",
    async function getRenditionPlaylist({ params, query, set, status }) {
      const access = await PlaybackService.authorize(params.playbackId, query.token);
      if (!access.ok) return status(access.code, { error: access.error });

      const body = await PlaybackService.renditionPlaylist(access.playable, params.rendition);
      if (body === null) return status(404, { error: "Rendition not found" });
      set.headers["content-type"] = HLS_CONTENT_TYPE;
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return body;
    },
    {
      params: RenditionParams,
      query: PlaybackQuery,
      response: { 200: t.String(), 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
