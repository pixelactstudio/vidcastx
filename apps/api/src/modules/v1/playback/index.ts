import type { ViewerSettings } from "@server/modules/v1/viewer-access/settings";
import type { ObjectInfo } from "@vidcastx/storage";
import { recordLiveViewer } from "@server/live/viewers";
import { WHEP_SESSION_ID } from "@server/live/whep";
import { requestClientIp, requestCountry } from "@server/modules/internal/client-ip";
import {
  PlaybackCallToAction,
  PlaybackPageResponse,
  UnlockPlaybackBody,
  ViewerTokenResponse,
} from "@server/modules/v1/viewer-access/model";
import { playbackRefusal, requestSite } from "@server/modules/v1/viewer-access/rules";
import { ViewerAccessService } from "@server/modules/v1/viewer-access/service";
import { OWN_HOSTS, viewerSettings } from "@server/modules/v1/viewer-access/settings";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import type { ImageRequest } from "../media/images";
import type { LivePlayable, LiveSegment } from "./live";
import type { Playable, PlaybackAccess, PlaybackClient, ServableSegment } from "./service";
import { ANIMATED_MAX_SIDE, planImage, renderedImageUrl, STILL_MAX_SIDE } from "../media/images";
import { FileReportBody, FileReportResponse } from "../reports/model";
import { ReportService } from "../reports/service";
import { PlaybackProgressResponse, ProgressReportBody, ProgressResponse } from "../viewer-progress/model";
import { ViewerProgressService } from "../viewer-progress/service";
import { LivePlayback } from "./live";
import {
  imageRateLimiter,
  progressRateLimiter,
  reportRateLimiter,
  unlockRateLimiter,
  viewRateLimiter,
  watchRateLimiter,
  whepRateLimiter,
} from "./rate-limit";
import { PlaybackService } from "./service";
import { playbackTokenViewer } from "./token";
import { whepSessionUrl } from "./urls";

const HLS_CONTENT_TYPE = "application/vnd.apple.mpegurl";
const VTT_CONTENT_TYPE = "text/vtt; charset=utf-8";

const PlaybackParams = t.Object({ playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }) });
const RenditionParams = t.Object({ playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }), rendition: t.String() });
const CaptionFileParams = t.Object({ playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }), file: t.String() });
const PlaybackQuery = t.Object({ token: t.Optional(t.String()) });
const DownloadParams = t.Object({
  playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }),
  name: t.Union([t.Literal("highest.mp4"), t.Literal("audio.m4a")]),
});
/** Smallest side of an image, in pixels. */
const IMAGE_MIN_SIDE = 16;
const StillQuery = t.Object({
  token: t.Optional(t.String()),
  time: t.Optional(t.Numeric({ minimum: 0, description: "Seconds into the video; omit for the poster" })),
  width: t.Optional(
    t.Numeric({ minimum: IMAGE_MIN_SIDE, maximum: STILL_MAX_SIDE, description: "Width in pixels, at most 1920" }),
  ),
  height: t.Optional(
    t.Numeric({ minimum: IMAGE_MIN_SIDE, maximum: STILL_MAX_SIDE, description: "Height in pixels, at most 1920" }),
  ),
  fit: t.Optional(
    t.Union([t.Literal("contain"), t.Literal("crop"), t.Literal("pad")], {
      description:
        "With both width and height: `contain` (default) keeps the aspect inside the box, `crop` fills it, `pad` letterboxes",
    }),
  ),
});
const AnimatedQuery = t.Object({
  token: t.Optional(t.String()),
  start: t.Optional(t.Numeric({ minimum: 0, description: "Seconds into the video; default 0" })),
  end: t.Optional(t.Numeric({ minimum: 0, description: "Default 5 seconds after `start`; at most 10 after" })),
  width: t.Optional(
    t.Numeric({
      minimum: IMAGE_MIN_SIDE,
      maximum: ANIMATED_MAX_SIDE,
      description: "Width in pixels, at most 640; default 320",
    }),
  ),
  height: t.Optional(
    t.Numeric({ minimum: IMAGE_MIN_SIDE, maximum: ANIMATED_MAX_SIDE, description: "Height in pixels, at most 640" }),
  ),
  fps: t.Optional(t.Numeric({ minimum: 1, maximum: 30, description: "Frames per second, default 15" })),
});
const LowLatencyParams = t.Object({
  playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }),
  rendition: t.String({ description: "A rendition of the session, e.g. `720p`, or `source` in passthrough mode" }),
  file: t.String({ description: "A media playlist of the rendition, e.g. `video1_stream.m3u8`" }),
});
// LL-HLS blocking reloads and delta updates (RFC 8216bis 6.2.5), passed through to MediaMTX.
const LowLatencyQuery = t.Object({
  token: t.Optional(t.String()),
  _HLS_msn: t.Optional(t.String({ description: "Answer once this media sequence number exists" })),
  _HLS_part: t.Optional(t.String({ description: "…and this part of it (with `_HLS_msn`)" })),
  _HLS_skip: t.Optional(t.String({ description: "`YES` or `v2`: a delta update that skips old segments" })),
});

const WhepSessionParams = t.Object({
  playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }),
  sessionId: t.String({ pattern: WHEP_SESSION_ID.source }),
});
// An SDP offer with every ICE candidate gathered is a few kilobytes; MediaMTX takes up to 64 KiB.
const WhepOfferBody = t.String({ minLength: 1, maxLength: 65_536, description: "The SDP offer (`application/sdp`)" });
// access: `public` or `signed`; version: the playlist version (`sb-…` for storyboard sheets) or a live
// stream's session ID; file: e.g. `0_segment000.ts`, or `lss_…_720p_00001.ts` for a live segment.
const SegmentParams = t.Object({
  playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }),
  access: t.String(),
  version: t.String(),
  file: t.String(),
});
// `token` is the playback token, or Bunny's token (with `expires` and `token_path`) in Bunny mode.
const SegmentQuery = t.Object({
  token: t.Optional(t.String()),
  expires: t.Optional(t.String()),
  token_path: t.Optional(t.String()),
});
const ErrorResponse = t.Object({ error: t.String() });

const NotPlayableResponse = t.Object({
  error: t.String(),
  code: t.Union([t.Literal("not_ready"), t.Literal("failed")]),
});

/** What a viewer is told of a video they may watch that has nothing to play. */
const NOT_PLAYABLE = {
  not_ready: { error: "This video is not ready to play yet", code: "not_ready" },
  failed: { error: "This video could not be processed", code: "failed" },
} as const;

const PlaybackTranscriptResponse = t.Object({
  language: t.String(),
  text: t.String(),
  segments: t.Array(t.Object({ start: t.Number(), end: t.Number(), text: t.String() })),
});

// The player makes this up once and keeps it (e.g. in localStorage).
const ViewerId = t.String({
  pattern: "^[A-Za-z0-9_-]{8,64}$",
  description: "Random ID the player generates and stores; dedupes views per viewer for 30 minutes",
});
const Referrer = t.String({
  maxLength: 253,
  description:
    "Host name of the page the viewer came from (`document.referrer`), the embedding site for an embed. Kept as a host name only; anything else counts as none.",
});
const ViewBody = t.Object({ viewerId: ViewerId, referrer: t.Optional(Referrer) });
const ViewResponse = t.Object({ counted: t.Boolean() });

const WatchBody = t.Object({
  viewerId: ViewerId,
  seconds: t.Number({
    minimum: 0,
    maximum: 3600,
    description: "Seconds played since the last report; at most 60 count.",
  }),
  position: t.Optional(t.Number({ minimum: 0, description: "The playhead, in seconds." })),
  duration: t.Optional(t.Number({ minimum: 0, description: "The video's length as the player sees it." })),
  ended: t.Optional(t.Boolean({ description: "Playback reached the end." })),
  referrer: t.Optional(Referrer),
});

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
  storyboardUrl: t.Nullable(
    t.String({ description: "Storyboard WebVTT URL for scrub previews (carries the token for signed videos)" }),
  ),
  createdAt: t.Date(),
  views: t.Optional(
    t.Integer({
      description:
        "Views counted so far. Absent for a live stream, when the watch page is off, or when the organization hides view counts.",
    }),
  ),
  tags: t.Optional(
    t.Array(t.String(), { description: "The video's tags. Absent for a live stream or when the watch page is off." }),
  ),
  summary: t.Optional(
    t.Nullable(
      t.String({
        description: "The AI summary; null when there is none. Absent for a live stream or when the watch page is off.",
      }),
    ),
  ),
  chapters: t.Optional(t.Array(t.Object({ start: t.Number(), title: t.String() }))),
  captions: t.Optional(
    t.Array(
      t.Object({
        language: t.String(),
        label: t.String(),
        url: t.String(),
        default: t.Boolean({ description: "Show this track without the viewer turning captions on" }),
        forced: t.Boolean({ description: "Forced narrative" }),
        kind: t.Union([t.Literal("subtitles"), t.Literal("captions")], {
          description: "`captions` are closed captions for deaf and hard-of-hearing viewers (SDH)",
        }),
      }),
    ),
  ),
  hasVideo: t.Boolean({ description: "False for an audio-only video: players show the poster (its waveform)" }),
  downloads: t.Array(
    t.Object({
      name: t.String({ description: "`highest.mp4` or `audio.m4a`" }),
      url: t.String({ description: "Download URL (carries the token for signed videos)" }),
    }),
    { description: "Files a viewer may download, when the owner turned downloads on" },
  ),
  live: t.Boolean({ description: "True for a live stream" }),
  liveStatus: t.Nullable(
    t.Union(
      [
        t.Literal("idle"),
        t.Literal("connected"),
        t.Literal("active"),
        t.Literal("disconnected"),
        t.Literal("disabled"),
      ],
      {
        description:
          "The live stream's status; null for a video. `playbackUrl` is set while `active` or `disconnected`.",
      },
    ),
  ),
  liveLatency: t.Nullable(
    t.Union([t.Literal("standard"), t.Literal("low")], {
      description:
        "The live session's latency while it plays: `low` is Low-Latency HLS (partial segments and blocking playlist reloads), and players should tune for it. Null for a video, or while the stream is not live.",
    }),
  ),
  dvrWindowSeconds: t.Nullable(
    t.Integer({
      minimum: 0,
      description:
        "Seconds a viewer can seek back while the stream is live (DVR); 0 when the stream has no DVR window. Null for a video.",
    }),
  ),
  startedAt: t.Nullable(
    t.String({
      format: "date-time",
      description: "When the live stream's running session started; null while it is not live, or for a video",
    }),
  ),
  lastSessionEndedAt: t.Nullable(
    t.String({
      format: "date-time",
      description:
        "When the stream's most recent session ended; null if never, while a session is open, or for a video",
    }),
  ),
  recordingPlaybackId: t.Nullable(
    t.String({ description: "Playback ID of the most recent ended session's recording, once it is ready" }),
  ),
  recordingToken: t.Nullable(
    t.String({
      description:
        "Playback token for a signed recording, pass it as `?token=`. Set only when this request carried a valid token for the signed stream, and expires no later than that token; null otherwise (public recordings need none)",
    }),
  ),
  webrtcUrl: t.Nullable(
    t.String({
      description:
        "WHEP endpoint for sub-second WebRTC playback (carries the token for signed streams). Set only while the live stream plays, when it has `webrtcPlayback` on and the install offers WebRTC; null otherwise. Players that cannot connect over WebRTC use `playbackUrl` (HLS).",
    }),
  ),
  callsToAction: t.Optional(
    t.Array(PlaybackCallToAction, {
      description:
        "The video's calls to action, for the player to show: `overlay` ones over the video between `startSeconds` and `endSeconds`, the `end` one on the end screen. Absent for a live stream.",
    }),
  ),
});

type HeaderMap = Record<string, string | number>;

type IncomingRequest = Parameters<typeof requestClientIp>[0];

/** The fields only a watch page shows, so only for a video whose watch page is on. */
async function watchPageFields(videoPlaybackId: string, settings: ViewerSettings | null) {
  if (!settings?.watchPage) return {};
  const { views, ...details } = await PlaybackService.watchPageDetails(videoPlaybackId);
  return settings.showViewCount ? { views, ...details } : details;
}

/**
 * `PlaybackService.authorize`, then the viewer restrictions of the video or stream (MKT-03, MKT-06):
 * its address rules and, for a request a browser makes from a site, its embed domains. 403 when
 * they refuse. The metadata route skips them: the watch page loads it from the app's server.
 */
async function authorizeViewer(
  playbackId: string,
  token: string | undefined,
  incoming: IncomingRequest,
): Promise<PlaybackAccess> {
  const access = await PlaybackService.authorize(playbackId, token);
  if (!access.ok) return access;
  const settings = await viewerSettings(playbackId);
  if (!settings) return access;
  const viewer = { ip: requestClientIp(incoming), site: requestSite(incoming.request.headers) };
  const refusal = playbackRefusal(settings, viewer, OWN_HOSTS);
  return refusal ? { ok: false, code: 403, error: refusal } : access;
}

/**
 * Cache rules: anything for a `signed` video is never stored (it is only
 * valid as long as the token). Public masters hold no secrets and may be
 * shared-cached briefly; responses carrying presigned URLs stay private.
 */
/** The caller's address (behind a trusted proxy, from its headers) and user agent. */
function playbackClient(incoming: Parameters<typeof requestClientIp>[0]): PlaybackClient {
  return {
    ip: requestClientIp(incoming),
    userAgent: incoming.request.headers.get("user-agent") ?? "",
    country: requestCountry(incoming),
  };
}

type TokenViewer =
  | { ok: true; viewerId: string; videoPlaybackId: string }
  | { ok: false; code: 400 | 401 | 403 | 404; error: string };

/**
 * The viewer a playback token names, for progress (MKT-27). The video must play (and a signed one
 * needs the token anyway); a token without a viewer is a client error.
 */
async function tokenViewer(playbackId: string, token: string | undefined): Promise<TokenViewer> {
  const access = await PlaybackService.authorize(playbackId, token);
  if (!access.ok) return access;
  if (access.playable.kind === "live") return { ok: false, code: 404, error: "Live streams have no progress" };
  if (!token) return { ok: false, code: 400, error: "Progress needs a playback token that names a viewer" };
  const { playable } = access;
  const viewerId = await playbackTokenViewer(token, { playbackId: playable.playbackId, orgId: playable.orgId });
  if (viewerId === null) return { ok: false, code: 400, error: "Progress needs a playback token that names a viewer" };
  // Progress belongs to the video, whichever of its playback IDs played it.
  return { ok: true, viewerId, videoPlaybackId: playable.videoPlaybackId };
}

function cacheControl(playable: Playable, kind: "shared" | "presigned"): string {
  if (playable.policy === "signed") return "private, no-store";
  return kind === "shared" ? "public, max-age=60" : "private, max-age=60";
}

/** One byte range (`bytes=0-99`, `bytes=100-`, `bytes=-100`); anything else is ignored (whole file). */
const SINGLE_RANGE = /^bytes=(\d+-\d*|-\d+)$/;

/** Headers every segment response carries; the body-specific ones are added by the caller. */
function segmentHeaders(segment: ServableSegment, info: ObjectInfo): Headers {
  const headers = new Headers({
    "content-type": segment.contentType,
    "cache-control": segment.cacheControl,
    "accept-ranges": "bytes",
    "access-control-allow-origin": "*",
  });
  if (segment.cdnCacheControl) headers.set("cdn-cache-control", segment.cdnCacheControl);
  if (info.etag) headers.set("etag", info.etag);
  if (info.lastModified) headers.set("last-modified", info.lastModified.toUTCString());
  return headers;
}

/** The path parameters of a segment URL. */
interface SegmentPathParams {
  playbackId: string;
  access: string;
  version: string;
  file: string;
}

/** The query of a segment URL. */
interface SegmentQueryParams {
  token?: string | undefined;
  expires?: string | undefined;
  token_path?: string | undefined;
}

function segmentRequest(params: SegmentPathParams, query: SegmentQueryParams) {
  return {
    ...params,
    credentials: { token: query.token, expires: query.expires, tokenPath: query.token_path },
  };
}

function errorResponse(code: number, error: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error }, { status: code, headers: { "access-control-allow-origin": "*", ...headers } });
}

/** Streams a segment from storage: 200, 206 for a range, 416 for a range past the end. */
async function serveSegment(segment: ServableSegment, rangeHeader: string | null): Promise<Response> {
  const range = rangeHeader && SINGLE_RANGE.test(rangeHeader) ? rangeHeader : undefined;
  const result = await PlaybackService.readSegment(segment, range);
  if (result.kind === "missing") return errorResponse(404, "Segment not found");
  if (result.kind === "unsatisfiable") {
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${String(result.size)}`, "access-control-allow-origin": "*" },
    });
  }
  const { object } = result;
  const headers = segmentHeaders(segment, object);
  headers.set("content-length", String(object.contentLength));
  if (object.contentRange) headers.set("content-range", object.contentRange);
  return new Response(object.body, { status: object.contentRange ? 206 : 200, headers });
}

async function segmentHead(segment: ServableSegment): Promise<Response> {
  const info = await PlaybackService.statSegment(segment);
  if (!info) return errorResponse(404, "Segment not found");
  const headers = segmentHeaders(segment, info);
  headers.set("content-length", String(info.size));
  return new Response(null, { status: 200, headers });
}

const SEGMENT_RESPONSES = {
  200: { description: "The segment's bytes" },
  206: { description: "One byte range of a video segment" },
  401: { description: "Signed video or stream and no token" },
  403: { description: "Invalid or expired token" },
  404: {
    description:
      "Unknown video or stream, CDN delivery off (videos), outdated version, another session's segment, the stream not live, or not a segment file",
  },
  416: { description: "The range starts past the end of the segment" },
  503: { description: "The live worker is unavailable for a moment; retry" },
};

/**
 * A live stream's playlists and metadata change every couple of seconds:
 * public ones may be cached for a second, signed ones never.
 */
function liveCacheControl(live: LivePlayable): string {
  return live.policy === "signed" ? "private, no-store" : "public, max-age=1";
}

/**
 * A low-latency media playlist: a blocking reload's answer depends only on its URL (the part it
 * waited for, which never stops existing in a later playlist), so a shared cache may keep it a
 * few seconds; a plain reload must reach the origin every time. Signed streams are never stored.
 */
function lowLatencyCacheControl(live: LivePlayable, blocking: boolean): string {
  if (live.policy === "signed") return "private, no-store";
  return blocking ? "public, max-age=6" : "no-cache";
}

/** While a live stream's worker is away (a restart, a move), players should retry shortly. */
const RETRY_AFTER_SECONDS = "1";

/** A live segment streamed through from the worker. */
function liveSegmentResponse(segment: LiveSegment): Response {
  const headers = new Headers({
    "content-type": segment.contentType,
    "cache-control": segment.cacheControl,
    "access-control-allow-origin": "*",
  });
  if (segment.cdnCacheControl) headers.set("cdn-cache-control", segment.cdnCacheControl);
  if (segment.contentLength !== null) headers.set("content-length", segment.contentLength);
  return new Response(segment.body, { status: 200, headers });
}

/** Serves a live segment from the worker that runs the stream, under the same URL rules as video segments. */
async function serveLiveSegment(
  live: LivePlayable,
  params: SegmentPathParams,
  query: SegmentQueryParams,
  method: string,
): Promise<Response> {
  const { credentials, access, version, file } = segmentRequest(params, query);
  const result = await LivePlayback.segment(live, {
    access,
    version,
    file,
    credentials,
    method: method === "HEAD" ? "HEAD" : "GET",
  });
  if (result.ok) return liveSegmentResponse(result.value);
  const headers: Record<string, string> = result.code === 503 ? { "retry-after": RETRY_AFTER_SECONDS } : {};
  return errorResponse(result.code, result.error, headers);
}

/**
 * Players on any site may load playback, so these routes answer with
 * `Access-Control-Allow-Origin: *` (and therefore never with credentials),
 * overriding the app-wide CORS policy.
 */
function allowAnyOrigin(headers: HeaderMap): void {
  headers["access-control-allow-origin"] = "*";
  delete headers["access-control-allow-credentials"];
  delete headers.vary;
}

const VIEWS_PATH = /^\/api\/v1\/playback\/pb_[A-Za-z0-9]+\/(?:views|watch|progress|reports)$/;
const WHEP_PATH = /^\/api\/v1\/playback\/pb_[A-Za-z0-9]+\/whep$/;
const UNLOCK_PATH = /^\/api\/v1\/playback\/pb_[A-Za-z0-9]+\/unlock$/;
const WHEP_SESSION_PATH = /^\/api\/v1\/playback\/pb_[A-Za-z0-9]+\/whep\/[0-9a-f-]+$/;

const SEGMENT_PATH = /^\/api\/v1\/playback\/(pb_[A-Za-z0-9]+)\/segments\/([^/]+)\/([^/]+)\/([^/]+)$/;

function decodedSegment(pathname: string): SegmentPathParams | null {
  const match = SEGMENT_PATH.exec(pathname);
  if (!match) return null;
  const [, playbackId = "", access = "", version = "", file = ""] = match;
  try {
    return {
      playbackId,
      access: decodeURIComponent(access),
      version: decodeURIComponent(version),
      file: decodeURIComponent(file),
    };
  } catch (error) {
    // A malformed escape cannot name a segment.
    if (error instanceof URIError) return { playbackId, access: "", version: "", file: "" };
    throw error;
  }
}

/**
 * Answers `HEAD` of a segment (CDNs check files with it). Elysia answers HEAD on a route with path
 * parameters by running the GET handler and reading the whole body to count it, which would stream
 * the file from storage; this reads only its headers. Runs as an `onRequest` hook (see `app.ts`).
 */
export async function answerSegmentHead({ request }: { request: Request }): Promise<Response | undefined> {
  if (request.method !== "HEAD") return undefined;
  const url = new URL(request.url);
  const params = decodedSegment(url.pathname);
  if (!params) return undefined;
  const query: SegmentQueryParams = {
    token: url.searchParams.get("token") ?? undefined,
    expires: url.searchParams.get("expires") ?? undefined,
    token_path: url.searchParams.get("token_path") ?? undefined,
  };
  const target = await PlaybackService.lookup(params.playbackId);
  // A live segment's headers come from the worker without its body.
  if (target?.kind === "live") return serveLiveSegment(target, params, query, "HEAD");
  const access = await PlaybackService.authorizeSegment(segmentRequest(params, query));
  if (!access.ok) return errorResponse(access.code, access.error);
  return segmentHead(access.segment);
}

/** The methods a browser may send cross-origin to a public playback path that needs a preflight. */
function preflightMethods(pathname: string): string | null {
  if (VIEWS_PATH.test(pathname) || WHEP_PATH.test(pathname) || UNLOCK_PATH.test(pathname)) return "POST, OPTIONS";
  if (WHEP_SESSION_PATH.test(pathname)) return "DELETE, OPTIONS";
  return null;
}

/**
 * Answers the browser preflight of `POST …/views` (and `…/progress`, `…/reports`), `POST …/whep`, `POST …/unlock` and `DELETE …/whep/:sessionId`
 * for any origin. Players on any site report views with a JSON body and post WebRTC offers as
 * `application/sdp`, which makes the browser ask first, and the app-wide CORS policy would refuse
 * every origin it does not trust. Runs as an `onRequest` hook ahead of that policy (see `app.ts`).
 */
export function answerPlaybackPreflight({ request }: { request: Request }): Response | undefined {
  if (request.method !== "OPTIONS") return undefined;
  const methods = preflightMethods(new URL(request.url).pathname);
  if (methods === null) return undefined;
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": methods,
      "access-control-allow-headers": "Content-Type",
      "access-control-max-age": "86400",
    },
  });
}

/** A WebRTC answer: the session's URL (`Location`, readable cross-origin) ends it with `DELETE`. */
function whepAnswerResponse(playbackId: string, answer: string, sessionId: string): Response {
  return new Response(answer, {
    status: 201,
    headers: {
      "content-type": "application/sdp",
      location: whepSessionUrl(playbackId, sessionId),
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-expose-headers": "Location",
    },
  });
}

/** Whether integer pixel sizes were asked for; the schema checks their range. */
function integerSides(query: { width?: number; height?: number }): boolean {
  return [query.width, query.height].every((side) => side === undefined || Number.isInteger(side));
}

/** Render (or find) an image of a video and redirect to it (API-24). */
async function serveImage(
  context: {
    params: { playbackId: string };
    token: string | undefined;
    client: Parameters<typeof requestClientIp>[0];
    set: { headers: HeaderMap };
  },
  request: ImageRequest,
) {
  const access = await authorizeViewer(context.params.playbackId, context.token, context.client);
  if (!access.ok) return { ok: false, code: access.code, error: access.error } as const;
  const playable = access.playable;
  if (playable.kind === "live") return { ok: false, code: 404, error: "A live stream has no images" } as const;
  const plan = planImage(
    {
      orgId: playable.orgId,
      storageId: playable.storageId,
      duration: playable.duration,
      hasVideo: playable.hasVideo,
      encrypted: playable.encrypted,
      sourceKey: playable.sourceKey,
      playlistKey: playable.storageKeys.get("hls_playlist"),
      playlistVersion: playable.playlistVersion,
    },
    request,
  );
  if (!plan.ok) return { ok: false, code: plan.code, error: plan.error } as const;
  const ip = requestClientIp(context.client);
  const rendered = await renderedImageUrl(plan, () => imageRateLimiter.isAllowed(ip));
  if (!rendered.ok) {
    if (rendered.code === 503) context.set.headers["retry-after"] = "5";
    return { ok: false, code: rendered.code, error: rendered.error } as const;
  }
  context.set.headers["cache-control"] = cacheControl(playable, "presigned");
  return { ok: true, url: rendered.url } as const;
}

/** The context the image routes read. */
interface ImageRouteContext {
  params: { playbackId: string };
  request: Request;
  server: Parameters<typeof requestClientIp>[0]["server"];
  set: { headers: HeaderMap };
  status: (code: 400 | 401 | 403 | 404 | 409 | 429 | 502 | 503, body: { error: string }) => unknown;
  redirect: (url: string, code: 302) => unknown;
}

async function stillImage(
  context: ImageRouteContext & {
    query: { token?: string; time?: number; width?: number; height?: number; fit?: "contain" | "crop" | "pad" };
  },
  format: "jpg" | "png" | "webp",
) {
  const { query } = context;
  if (!integerSides(query)) return context.status(400, { error: "width and height are whole pixels" });
  const result = await serveImage(
    { params: context.params, token: query.token, client: context, set: context.set },
    { kind: "still", format, time: query.time ?? 0, width: query.width, height: query.height, fit: query.fit },
  );
  return result.ok ? context.redirect(result.url, 302) : context.status(result.code, { error: result.error });
}

async function animatedImage(
  context: ImageRouteContext & {
    query: { token?: string; start?: number; end?: number; width?: number; height?: number; fps?: number };
  },
  format: "gif" | "webp",
) {
  const { query } = context;
  if (!integerSides(query)) return context.status(400, { error: "width and height are whole pixels" });
  if (query.start !== undefined && query.end !== undefined && query.end <= query.start) {
    return context.status(400, { error: "end must be after start" });
  }
  const result = await serveImage(
    { params: context.params, token: query.token, client: context, set: context.set },
    {
      kind: "animated",
      format,
      start: query.start,
      end: query.end,
      width: query.width,
      height: query.height,
      fps: query.fps === undefined ? undefined : Math.round(query.fps),
    },
  );
  return result.ok ? context.redirect(result.url, 302) : context.status(result.code, { error: result.error });
}

const IMAGE_RESPONSES = {
  302: { description: "Redirect to a presigned URL of the image" },
  400: { description: "A range or size the image cannot have" },
  401: { description: "Signed video and no token" },
  403: { description: "Invalid or expired token" },
  404: { description: "Unknown, trashed or not-ready video, a live stream, or an audio-only video" },
  409: { description: "An encrypted video whose source file was deleted" },
  429: { description: "Too many new images from this address; cached ones are still served" },
  503: { description: "Still rendering after 30 seconds; try again (`Retry-After`)" },
};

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
    async function getPlaybackMetadata({ params, query, request, server, set, status }) {
      const access = await PlaybackService.authorize(params.playbackId, query.token);
      if (!access.ok) {
        const reason = access.code === 404 ? await PlaybackService.notPlayable(params.playbackId, query.token) : null;
        return reason ? status(409, NOT_PLAYABLE[reason]) : status(access.code, { error: access.error });
      }
      await PlaybackService.noteWatched(access.playable, playbackClient({ request, server }));

      set.headers["cache-control"] =
        access.playable.kind === "live"
          ? liveCacheControl(access.playable)
          : cacheControl(access.playable, "presigned");
      if (access.playable.kind !== "video") return PlaybackService.metadata(access.playable, access.grant);
      const [metadata, settings] = await Promise.all([
        PlaybackService.metadata(access.playable, access.grant),
        viewerSettings(params.playbackId),
      ]);
      const details = await watchPageFields(access.playable.videoPlaybackId, settings);
      return { ...metadata, ...details, callsToAction: settings?.callsToAction ?? [] };
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      detail: operation("Playback", "Get playback metadata", {
        auth: "public",
        description:
          "What a watch or embed page needs, for a video or a live stream (`live: true`), with the video's calls to action and, while its watch page is on, its view count, tags and AI summary. Signed videos and streams need `?token=`; every URL in the response carries it. A live stream's `playbackUrl` is set while it is `active` or reconnecting (`disconnected`); poll this to follow its status. A public video (or a signed one with a valid token) that is still being processed answers 409 with the code `not_ready`, and one whose processing failed 409 with `failed`; a private one stays 404.",
      }),
      response: {
        200: PlaybackMetadataResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: NotPlayableResponse,
      },
    },
  )
  .get(
    "/:playbackId/page",
    async function getPlaybackPage({ params, set, status }) {
      const [playable, settings] = await Promise.all([
        PlaybackService.lookup(params.playbackId),
        viewerSettings(params.playbackId),
      ]);
      // Without a token only a public video is known to the visitor before it is ready.
      const known = playable !== null || (await PlaybackService.notPlayable(params.playbackId, undefined)) !== null;
      if (!known || !settings) return status(404, { error: "Playback not found" });
      set.headers["cache-control"] = "public, max-age=30";
      return {
        access: !playable || playable.policy === "public" ? ("public" as const) : settings.access,
        watchPage: settings.watchPage,
        embed: settings.embed,
        embedDomains: [...settings.embedDomains],
        branding: settings.branding,
      };
    },
    {
      params: PlaybackParams,
      detail: operation("Playback", "Get the watch page settings", {
        auth: "public",
        description:
          "How the watch page and embed of a video or live stream behave, without a token: who may watch (`access`), whether each page exists, the sites that may frame the embed, and the organization's branding. Holds no title or media. A public video answers while it is still being processed, or when that failed; a private one only once it is ready.",
      }),
      response: { 200: PlaybackPageResponse, 404: ErrorResponse },
    },
  )
  .post(
    "/:playbackId/unlock",
    async function unlockPlayback({ params, body, request, server, status }) {
      const ip = requestClientIp({ request, server });
      if (!(await unlockRateLimiter.isAllowed(ip))) return status(429, { error: "Too many tries. Try again later." });
      const result = await ViewerAccessService.unlockWithPassword(params.playbackId, body.password);
      if (!result.ok) return status(result.code, { error: result.error });
      return result.value;
    },
    {
      params: PlaybackParams,
      body: UnlockPlaybackBody,
      detail: operation("Playback", "Unlock a video with its password", {
        auth: "public",
        description:
          "For a private video whose viewer access is `password`: a playback token, for the organization's default lifetime, when the password is right. At most 10 tries a minute from one address.",
      }),
      response: {
        200: ViewerTokenResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )
  .post(
    "/:playbackId/views",
    async function recordPlaybackView({ params, query, body, request, server, status }) {
      const client = playbackClient({ request, server });
      if (!(await viewRateLimiter.isAllowed(client.ip)))
        return status(429, { error: "Too many requests. Try again later." });

      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      return { counted: await PlaybackService.recordView(access.playable, body.viewerId, client, body.referrer) };
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      detail: operation("Playback", "Count a view", {
        auth: "public",
        description:
          "Call once when playback starts. A view counts only after the same address loaded the video's metadata or master playlist, and at most once per video per view window (30 minutes by default) for each `viewerId` and for each address and browser. Signed videos need `?token=`.",
      }),
      body: ViewBody,
      response: {
        200: ViewResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )
  .get(
    "/:playbackId/progress",
    async function getPlaybackProgress({ params, query, set, status }) {
      const viewer = await tokenViewer(params.playbackId, query.token);
      if (!viewer.ok) return status(viewer.code, { error: viewer.error });
      set.headers["cache-control"] = "private, no-store";
      return { progress: await ViewerProgressService.forPlayback(viewer.videoPlaybackId, viewer.viewerId) };
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      detail: operation("Playback", "Get the viewer's progress", {
        auth: "public",
        description:
          "Where the viewer named in `?token=` stopped, to resume there. The token comes from `POST /v1/videos/:id/playback-token` with `viewerId`; works for public videos too. Without a viewer in the token: 400.",
      }),
      response: {
        200: PlaybackProgressResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
      },
    },
  )
  .post(
    "/:playbackId/progress",
    async function reportPlaybackProgress({ params, query, body, request, server, status }) {
      const client = playbackClient({ request, server });
      if (!(await progressRateLimiter.isAllowed(client.ip)))
        return status(429, { error: "Too many requests. Try again later." });
      const viewer = await tokenViewer(params.playbackId, query.token);
      if (!viewer.ok) return status(viewer.code, { error: viewer.error });
      const progress = await ViewerProgressService.record(viewer.videoPlaybackId, viewer.viewerId, body);
      if (!progress) return status(404, { error: "Playback not found" });
      return progress;
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      detail: operation("Playback", "Report the viewer's progress", {
        auth: "public",
        description:
          "The player reports where the viewer is and what they played since the last report, every 10 seconds or so and when playback pauses or ends. Only for a viewer named in `?token=`. Watching 90% of the video completes it and sends `video.viewer.completed`.",
      }),
      body: ProgressReportBody,
      response: {
        200: ProgressResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )
  .post(
    "/:playbackId/reports",
    async function reportPlaybackAbuse({ params, query, body, request, server, status }) {
      const client = playbackClient({ request, server });
      if (!(await reportRateLimiter.isAllowed(client.ip)))
        return status(429, { error: "Too many reports. Try again later." });
      const access = await PlaybackService.authorize(params.playbackId, query.token);
      if (!access.ok) return status(access.code, { error: access.error });
      if (access.playable.kind === "live") return status(404, { error: "Live streams cannot be reported here" });
      // Reports belong to the video, whichever of its playback IDs played it.
      const result = await ReportService.file(access.playable.videoPlaybackId, body, client.ip);
      if (!result) return status(404, { error: "Playback not found" });
      return { received: true as const };
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      detail: operation("Playback", "Report a video", {
        auth: "public",
        description:
          "A viewer reports the video from its watch page or embed. The organization's owners and admins see it (`GET /v1/reports`) and get `abuse_report.created`. Signed videos need `?token=`. At most 5 reports per 10 minutes per address.",
      }),
      body: FileReportBody,
      response: {
        200: FileReportResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )
  .post(
    "/:playbackId/watch",
    async function recordPlaybackWatchTime({ params, query, body, request, server, status }) {
      const client = playbackClient({ request, server });
      if (!(await watchRateLimiter.isAllowed(client.ip)))
        return status(429, { error: "Too many requests. Try again later." });

      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      return { counted: await PlaybackService.recordWatch(access.playable, body, client) };
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      detail: operation("Playback", "Report watch time", {
        auth: "public",
        description:
          'Call every 15 seconds or so while the video plays, on pause, at the end (`ended: true`) and when the page closes, with the seconds played since the last report (seeks excluded). It counts only for a `viewerId` whose view was counted, or who reported, in the last 30 minutes; at most 60 seconds count per report. Feeds the video\'s analytics: watch time, and completions once per viewer and view window. Live streams answer `{ "counted": false }`. Signed videos need `?token=`.',
      }),
      body: WatchBody,
      response: {
        200: ViewResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )
  .post(
    "/:playbackId/whep",
    async function offerWebrtcPlayback({ params, query, body, request, server }) {
      const clientIp = requestClientIp({ request, server });
      if (!(await whepRateLimiter.isAllowed(clientIp))) {
        return errorResponse(429, "Too many WebRTC offers; play over HLS or try again later", {
          "retry-after": "60",
        });
      }
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return errorResponse(access.code, access.error);
      if (access.playable.kind !== "live") return errorResponse(404, "WebRTC playback is only for live streams");

      const result = await LivePlayback.whepOffer(access.playable, body, access.token);
      if (!result.ok) {
        const headers: Record<string, string> = result.code === 503 ? { "retry-after": RETRY_AFTER_SECONDS } : {};
        return errorResponse(result.code, result.error, headers);
      }
      return whepAnswerResponse(params.playbackId, result.value.answer, result.value.sessionId);
    },
    {
      params: PlaybackParams,
      query: PlaybackQuery,
      // The offer is `application/sdp`: read it as text whatever the label.
      parse: "text",
      body: WhepOfferBody,
      detail: operation("Playback", "Start WebRTC playback (WHEP)", {
        auth: "public",
        description:
          "Sub-second playback of a live stream over WebRTC (WHEP, RFC 9725), for streams with `webrtcPlayback` on while they play: post an SDP offer (`Content-Type: application/sdp`) with its ICE candidates gathered, get the SDP answer and, in `Location`, the session URL to `DELETE` when done. Use `webrtcUrl` from the playback metadata, which carries the token of a signed stream. Trickle ICE (`PATCH`) is not supported. Media flows over UDP straight from the live server, never through a CDN, in the encoder's one quality; fall back to `playbackUrl` (HLS) when WebRTC cannot connect.",
        responses: {
          201: { description: "The SDP answer (`application/sdp`); `Location` names the session" },
          400: { description: "Invalid SDP offer" },
          401: { description: "Signed stream and no token" },
          403: { description: "Invalid or expired token" },
          404: { description: "Unknown stream, not live, or WebRTC playback not enabled for it (or the install)" },
          429: { description: "More than 10 offers in a minute from this address; play over HLS" },
          503: {
            description:
              "The live server could not be reached, or the stream has `LIVE_WEBRTC_MAX_VIEWERS` WebRTC viewers already; play over HLS",
          },
        },
      }),
    },
  )
  .delete(
    "/:playbackId/whep/:sessionId",
    async function endWebrtcPlayback({ params }) {
      // The session ID is the secret MediaMTX named the session with: it alone may end it.
      const playable = await PlaybackService.lookup(params.playbackId);
      const ended = playable?.kind === "live" && (await LivePlayback.endWhep(playable, params.sessionId));
      if (!ended) return errorResponse(404, "WebRTC session not found");
      return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*" } });
    },
    {
      params: WhepSessionParams,
      detail: operation("Playback", "End WebRTC playback", {
        auth: "public",
        description:
          "Ends a WebRTC session started with `POST /api/v1/playback/{playbackId}/whep`: the URL is that response's `Location`. Sessions also end by themselves when the viewer's connection goes away.",
        responses: {
          204: { description: "The session ended" },
          404: { description: "Unknown or already ended session" },
        },
      }),
    },
  )
  .get(
    "/:playbackId/master.m3u8",
    async function getMasterPlaylist({ params, query, request, server, set, status }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });
      await PlaybackService.noteWatched(access.playable, playbackClient({ request, server }));

      if (access.playable.kind === "live") {
        const live = await LivePlayback.masterPlaylist(access.playable, access.token);
        if (!live.ok && live.code === 503) {
          set.headers["retry-after"] = RETRY_AFTER_SECONDS;
          return status(503, { error: live.error });
        }
        if (!live.ok) return status(404, { error: live.error });
        set.headers["content-type"] = HLS_CONTENT_TYPE;
        set.headers["cache-control"] = liveCacheControl(access.playable);
        return live.value;
      }

      const body = await PlaybackService.masterPlaylist(access.playable, access.token);
      if (body === null) return status(404, { error: "Playback not found" });
      set.headers["content-type"] = HLS_CONTENT_TYPE;
      set.headers["cache-control"] = cacheControl(access.playable, "shared");
      return body;
    },
    {
      detail: operation("Playback", "Get the HLS master playlist", {
        auth: "public",
        description:
          "Variant playlists point back at this API; signed videos and streams need `?token=`. For a live stream it is proxied from the live worker and cached for a second; 404 while the stream is not live, 503 (with `Retry-After`) while its worker is briefly unavailable.",
      }),
      params: PlaybackParams,
      query: PlaybackQuery,
      response: { 200: t.String(), 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 503: ErrorResponse },
    },
  )
  .get(
    "/:playbackId/thumbnail.jpg",
    async function getThumbnail({ params, query, request, server, set, status, redirect }) {
      if (query.time !== undefined || query.width !== undefined || query.height !== undefined) {
        return stillImage({ params, query, request, server, set, status, redirect }, "jpg");
      }
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      const url = await PlaybackService.assetUrl(access.playable, "thumbnail");
      if (!url) return status(404, { error: "Thumbnail not found" });
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return redirect(url, 302);
    },
    {
      detail: operation("Playback", "Get the poster or a still", {
        auth: "public",
        description:
          "Without a query, redirects to the poster. With `time`, `width` or `height`, redirects to a JPEG still of the video at `time` seconds (default 0), resized to fit: rendered by the transcoder on first request (the request waits for it), then served from storage. An audio-only video's poster is its waveform; it has no stills.",
        responses: IMAGE_RESPONSES,
      }),
      params: PlaybackParams,
      query: StillQuery,
    },
  )
  .get(
    "/:playbackId/thumbnail.png",
    async function getPngStill(context) {
      return stillImage(context, "png");
    },
    {
      detail: operation("Playback", "Get a PNG still", {
        auth: "public",
        description: "A PNG still at `time` seconds; the same options as `thumbnail.jpg`.",
        responses: IMAGE_RESPONSES,
      }),
      params: PlaybackParams,
      query: StillQuery,
    },
  )
  .get(
    "/:playbackId/thumbnail.webp",
    async function getWebpStill(context) {
      return stillImage(context, "webp");
    },
    {
      detail: operation("Playback", "Get a WebP still", {
        auth: "public",
        description: "A WebP still at `time` seconds; the same options as `thumbnail.jpg`.",
        responses: IMAGE_RESPONSES,
      }),
      params: PlaybackParams,
      query: StillQuery,
    },
  )
  .get(
    "/:playbackId/animated.gif",
    async function getAnimatedGif(context) {
      return animatedImage(context, "gif");
    },
    {
      detail: operation("Playback", "Get an animated GIF", {
        auth: "public",
        description:
          "An animated GIF of `start` to `end` seconds (at most 10 seconds), 320 pixels wide by default, at `fps` frames per second (default 15). Rendered on first request, then served from storage.",
        responses: IMAGE_RESPONSES,
      }),
      params: PlaybackParams,
      query: AnimatedQuery,
    },
  )
  .get(
    "/:playbackId/animated.webp",
    async function getAnimatedWebp(context) {
      return animatedImage(context, "webp");
    },
    {
      detail: operation("Playback", "Get an animated WebP", {
        auth: "public",
        description: "An animated WebP; the same options as `animated.gif`, and smaller.",
        responses: IMAGE_RESPONSES,
      }),
      params: PlaybackParams,
      query: AnimatedQuery,
    },
  )
  .get(
    "/:playbackId/key",
    async function getHlsKey({ params, query, request, server, status }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });
      if (access.playable.kind === "live") return status(404, { error: "Key not found" });
      const key = await PlaybackService.hlsKey(access.playable);
      if (!key) return status(404, { error: "Key not found" });
      return new Response(new Uint8Array(key), {
        headers: {
          "content-type": "application/octet-stream",
          "cache-control": access.playable.policy === "signed" ? "private, no-store" : "private, max-age=3600",
          "access-control-allow-origin": "*",
        },
      });
    },
    {
      detail: operation("Playback", "Get the decryption key", {
        auth: "public",
        description:
          "The 16-byte AES-128 key of an encrypted video (MKT-04), which its media playlists name in `#EXT-X-KEY`. Served under the video's playback rules: a signed video's needs `?token=`, a public video's is public too. This keeps segments useless away from the player's API; it is not DRM.",
        responses: {
          200: { description: "The key, 16 bytes" },
          401: { description: "Signed video and no token" },
          403: { description: "Invalid or expired token" },
          404: { description: "Unknown video, or one that is not encrypted" },
        },
      }),
      params: PlaybackParams,
      query: PlaybackQuery,
    },
  )
  .get(
    "/:playbackId/download/:name",
    async function getDownload({ params, query, request, server, set, status, redirect }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });
      if (access.playable.kind === "live") return status(404, { error: "Download not found" });
      const url = await PlaybackService.downloadUrl(access.playable, params.name, access.grant);
      if (!url) return status(404, { error: "Download not found" });
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return redirect(url, 302);
    },
    {
      detail: operation("Playback", "Download a video file", {
        auth: "public",
        description:
          "Redirects to a download of the video (MKT-07), saved under its title: `highest.mp4` (H.264 and AAC, at most 1080p) or `audio.m4a`. Only the downloads its `mp4Support` asks for exist, once ready. Signed videos need `?token=`.",
        responses: {
          302: { description: "Redirect to a presigned URL of the file" },
          401: { description: "Signed video and no token" },
          403: { description: "Invalid or expired token" },
          404: { description: "Unknown video, or no such download ready" },
        },
      }),
      params: DownloadParams,
      query: PlaybackQuery,
    },
  )
  .get(
    "/:playbackId/audio/:file",
    async function getAudioTrackPlaylist({ params, query, request, server, set, status }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });
      if (access.playable.kind === "live") return status(404, { error: "Audio track not found" });
      const body = await PlaybackService.uploadedAudioPlaylist(access.playable, params.file, access.grant);
      if (body === null) return status(404, { error: "Audio track not found" });
      set.headers["content-type"] = HLS_CONTENT_TYPE;
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return body;
    },
    {
      detail: operation("Playback", "Get an audio track playlist", {
        auth: "public",
        description:
          "The HLS media playlist of an uploaded audio track (`<trackId>.m3u8`), which the master playlist offers as an alternate audio rendition. Segments are presigned.",
      }),
      params: CaptionFileParams,
      query: PlaybackQuery,
      response: { 200: t.String(), 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )
  .get(
    "/:playbackId/preview.webm",
    async function getPreview({ params, query, request, server, set, status, redirect }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      const url = await PlaybackService.assetUrl(access.playable, "preview_gif");
      if (!url) return status(404, { error: "Preview not found" });
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return redirect(url, 302);
    },
    {
      detail: operation("Playback", "Get the hover preview", {
        auth: "public",
        description: "Redirects to the short preview clip.",
        responses: {
          302: { description: "Redirect to a presigned URL of the file" },
          401: { description: "Signed video and no token" },
          403: { description: "Invalid or expired token" },
          404: { description: "Unknown, trashed or not-ready video, or the file does not exist" },
        },
      }),
      params: PlaybackParams,
      query: PlaybackQuery,
    },
  )
  .get(
    "/:playbackId/storyboard.vtt",
    async function getStoryboard({ params, query, request, server, set, status }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      const body = await PlaybackService.storyboard(access.playable, access.grant);
      if (body === null) return status(404, { error: "Storyboard not found" });
      set.headers["content-type"] = VTT_CONTENT_TYPE;
      const shareable = PlaybackService.hasShareablePlaylists(access.playable);
      set.headers["cache-control"] = cacheControl(access.playable, shareable ? "shared" : "presigned");
      return body;
    },
    {
      detail: operation("Playback", "Get the storyboard", {
        auth: "public",
        description:
          "WebVTT scrub previews: each cue points at a region of a presigned sprite sheet (`…sheet-0.jpg?…#xywh=x,y,w,h`). Signed videos need `?token=`.",
      }),
      params: PlaybackParams,
      query: PlaybackQuery,
      response: { 200: t.String(), 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )
  .get(
    "/:playbackId/transcript",
    async function getPlaybackTranscript({ params, query, request, server, set, status }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      const transcript = await PlaybackService.transcript(access.playable);
      if (!transcript) return status(404, { error: "Transcript not found" });
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return transcript;
    },
    {
      detail: operation("Playback", "Get the transcript", {
        auth: "public",
        description:
          "The speech-to-text transcript of a video, with segment start and end times in seconds, for a transcript panel next to the player. Signed videos need `?token=`. 404 for a live stream or a video the AI pipeline has not transcribed.",
      }),
      params: PlaybackParams,
      query: PlaybackQuery,
      response: { 200: PlaybackTranscriptResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )
  .get(
    "/:playbackId/subtitles/:file",
    async function getSubtitlePlaylist({ params, query, request, server, set, status }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      if (access.playable.kind === "live") {
        const live = await LivePlayback.subtitlePlaylist(access.playable, params.file, access.grant);
        if (!live.ok && live.code === 503) {
          set.headers["retry-after"] = RETRY_AFTER_SECONDS;
          return status(503, { error: live.error });
        }
        if (!live.ok) return status(404, { error: live.error });
        set.headers["content-type"] = HLS_CONTENT_TYPE;
        set.headers["cache-control"] = liveCacheControl(access.playable);
        return live.value;
      }

      const body = await PlaybackService.subtitlePlaylist(access.playable, params.file, access.grant);
      if (body === null) return status(404, { error: "Subtitles not found" });
      set.headers["content-type"] = HLS_CONTENT_TYPE;
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return body;
    },
    {
      detail: operation("Playback", "Get a subtitle playlist", {
        auth: "public",
        description:
          "The HLS subtitles rendition of a caption track (e.g. `en.m3u8`), pointing at its presigned WebVTT file. For a live stream with live captions: the worker's sliding window of WebVTT segments, cached for a second, each served through the segment route (or the CDN); 404 while the stream is not live, 503 (with `Retry-After`) while its worker is briefly unavailable.",
      }),
      params: CaptionFileParams,
      query: PlaybackQuery,
      response: { 200: t.String(), 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 503: ErrorResponse },
    },
  )
  .get(
    "/:playbackId/captions/:file",
    async function getCaptions({ params, query, request, server, set, status, redirect }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      const url = await PlaybackService.captionsFileUrl(access.playable, params.file, "vtt", access.grant);
      if (!url) return status(404, { error: "Captions not found" });
      set.headers["cache-control"] = cacheControl(access.playable, "presigned");
      return redirect(url, 302);
    },
    {
      detail: operation("Playback", "Get a captions file", {
        auth: "public",
        description: "Redirects to the WebVTT captions of the track (e.g. `en.vtt`).",
        responses: {
          302: { description: "Redirect to a presigned URL of the file" },
          401: { description: "Signed video and no token" },
          403: { description: "Invalid or expired token" },
          404: { description: "Unknown, trashed or not-ready video, or no captions in that language" },
        },
      }),
      params: CaptionFileParams,
      query: PlaybackQuery,
    },
  )
  .get(
    "/:playbackId/segments/:access/:version/:file",
    async function getSegment({ params, query, request }) {
      const target = await PlaybackService.lookup(params.playbackId);
      if (target?.kind === "live") return serveLiveSegment(target, params, query, request.method);

      const access = await PlaybackService.authorizeSegment(segmentRequest(params, query));
      if (!access.ok) return errorResponse(access.code, access.error);
      return serveSegment(access.segment, request.headers.get("range"));
    },
    {
      detail: operation("Playback", "Get a segment", {
        auth: "public",
        description:
          "Live streams: their rendition playlists always point here (on the CDN when `PLAYBACK_DELIVERY=cdn`), and the segment is streamed from the live worker that runs the stream; the version is the session ID. Videos: with `PLAYBACK_DELIVERY=cdn`, rendition playlists (media segments) and storyboards (sprite sheets, version `sb-…`) point at these URLs on the CDN, and the CDN fetches them here. Public files are cached for a year (`immutable`), signed ones only behind the edge's token check (`?token=`, or Bunny's `token`, `expires` and `token_path`); without a CDN, a signed live stream's segments take `?token=`. Videos support `Range`; both support `HEAD`.",
        responses: SEGMENT_RESPONSES,
      }),
      params: SegmentParams,
      query: SegmentQuery,
    },
  )
  .get(
    "/:playbackId/ll/:rendition/:file",
    async function getLowLatencyPlaylist({ params, query, request, server, set, status }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });
      if (access.playable.kind !== "live") return status(404, { error: "Rendition not found" });

      const live = await LivePlayback.lowLatencyPlaylist(
        access.playable,
        {
          rendition: params.rendition,
          file: params.file,
          reload: { msn: query._HLS_msn, part: query._HLS_part, skip: query._HLS_skip },
        },
        access.grant,
      );
      if (!live.ok && live.code === 503) {
        set.headers["retry-after"] = RETRY_AFTER_SECONDS;
        return status(503, { error: live.error });
      }
      if (!live.ok && live.code === 400) return status(400, { error: live.error });
      if (!live.ok) return status(404, { error: live.error });
      await recordLiveViewer(access.playable.sessionId, playbackClient({ request, server }));
      set.headers["content-type"] = HLS_CONTENT_TYPE;
      set.headers["cache-control"] = lowLatencyCacheControl(access.playable, live.value.blocking);
      return live.value.body;
    },
    {
      detail: operation("Playback", "Get a low-latency media playlist", {
        auth: "public",
        description:
          "A media playlist of a live stream with `latency: low` (Low-Latency HLS, packaged by MediaMTX). Supports blocking reloads (`_HLS_msn`, `_HLS_part`: the answer waits until that part exists) and delta updates (`_HLS_skip`). Init sections, segments, parts and preload hints point at the segment route (or the CDN). 400 when a blocking reload asks for a part too far ahead; 503 (with `Retry-After`) while the stream's packager is briefly unavailable.",
      }),
      params: LowLatencyParams,
      query: LowLatencyQuery,
      response: {
        200: t.String(),
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        503: ErrorResponse,
      },
    },
  )
  .get(
    "/:playbackId/:rendition",
    async function getRenditionPlaylist({ params, query, request, server, set, status }) {
      const access = await authorizeViewer(params.playbackId, query.token, { request, server });
      if (!access.ok) return status(access.code, { error: access.error });

      if (access.playable.kind === "live") {
        const live = await LivePlayback.renditionPlaylist(access.playable, params.rendition, access.grant);
        if (!live.ok && live.code === 503) {
          set.headers["retry-after"] = RETRY_AFTER_SECONDS;
          return status(503, { error: live.error });
        }
        if (!live.ok) return status(404, { error: live.error });
        await recordLiveViewer(access.playable.sessionId, playbackClient({ request, server }));
        set.headers["content-type"] = HLS_CONTENT_TYPE;
        set.headers["cache-control"] = liveCacheControl(access.playable);
        return live.value;
      }

      const body = await PlaybackService.renditionPlaylist(access.playable, params.rendition, access.grant);
      if (body === null) return status(404, { error: "Rendition not found" });
      set.headers["content-type"] = HLS_CONTENT_TYPE;
      const shareable = PlaybackService.hasShareablePlaylists(access.playable);
      set.headers["cache-control"] = cacheControl(access.playable, shareable ? "shared" : "presigned");
      return body;
    },
    {
      detail: operation("Playback", "Get a rendition playlist", {
        auth: "public",
        description:
          "A variant playlist. Segment URLs are presigned for two hours, or point at the CDN when `PLAYBACK_DELIVERY=cdn`. For a live stream: the worker's sliding window, cached for a second, with segments served through this API (or the CDN).",
      }),
      params: RenditionParams,
      query: PlaybackQuery,
      response: { 200: t.String(), 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 503: ErrorResponse },
    },
  );
