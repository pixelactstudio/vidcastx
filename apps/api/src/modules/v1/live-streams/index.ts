import type { Principal } from "@server/auth/principal";
import type { LiveSessionEndReason, LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { FEATURE_OFF } from "@server/lib/features";
import { emitLiveSessionEnded, emitLiveStreamDeleted, emitLiveStreamEvent } from "@server/live/events";
import { readLiveStreamHealth } from "@server/live/health";
import { iceServersFor } from "@server/live/ice-servers";
import { startCompleteCooldown, WEBRTC_NEEDS_STANDARD } from "@server/live/ingest-auth";
import { disconnectPublisherBestEffort } from "@server/live/ingest-sync";
import { moveLiveStream } from "@server/live/lifecycle";
import { ingestServerOf } from "@server/live/placement";
import { presentLiveStream } from "@server/live/presenter";
import { PUBLISH_TOKEN_DEFAULT_TTL_SECONDS, signPublishToken } from "@server/live/publish-token";
import { discardRecordingVideos, queueRecordingBestEffort } from "@server/live/recording";
import { readBitrateHistory, readFramesInError } from "@server/live/session-stats";
import { liveSettings } from "@server/live/settings";
import { signalLiveEndedBestEffort } from "@server/live/signals";
import { isLive } from "@server/live/transitions";
import { liveUploadTestRateLimiter } from "@server/modules/internal/rate-limiter";
import { resolveOrgLimits } from "@server/modules/v1/organization-limits/service";
import { resolveOrgDefaults } from "@server/modules/v1/organization-settings/service";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { playbackTokenTtl } from "@server/modules/v1/playback/settings";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { decodeListCursor, decodeRankedCursor } from "@server/modules/v1/videos/list-cursor";
import { PlaybackTokenBody, PlaybackTokenResponse } from "@server/modules/v1/videos/model";
import { whipUrl } from "@server/modules/v1/whip";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  CreateLiveStreamBody,
  DeleteLiveStreamResponse,
  ErrorResponse,
  ListLiveSessionsQuery,
  ListLiveStreamsQuery,
  LiveSessionListResponse,
  LiveStreamHealthResponse,
  LiveStreamIdParam,
  LiveStreamLimitsResponse,
  LiveStreamListResponse,
  LiveStreamResponse,
  LiveStreamWithActivityResponse,
  LiveStreamWithKeyResponse,
  PublishTokenBody,
  PublishTokenResponse,
  UpdateLiveStreamBody,
  UploadTestBody,
  UploadTestResponse,
} from "./model";
import { LiveStreamService, withActivity } from "./service";
import { simulcastTargetController } from "./simulcast-targets";

/**
 * TURN credentials outlive the publish token: coturn checks them again on every allocation refresh,
 * so they must last as long as a broadcast can.
 */
const TURN_CREDENTIAL_TTL_SECONDS = 12 * 60 * 60;

/** Responses of the routes that move a stream between statuses. */
const MOVE_RESPONSES = { 200: LiveStreamResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse };

/**
 * Move the caller's stream to `to`. A stream already there is left alone
 * (the call is idempotent); any other refused move is a 409.
 */
async function moveTo(id: string, orgId: string, to: LiveStreamStatus, endReason: LiveSessionEndReason) {
  const result = await moveLiveStream(id, to, { endReason, orgId });
  if (!result.ok && result.reason === "not_found") {
    return { ok: false as const, code: 404 as const, error: "Live stream not found" };
  }
  if (!result.ok && result.current !== to) {
    return { ok: false as const, code: 409 as const, error: `The live stream is ${result.current}` };
  }
  const stream = await LiveStreamService.get(id, orgId);
  if (!stream) return { ok: false as const, code: 404 as const, error: "Live stream not found" };
  return { ok: true as const, stream: presentLiveStream(stream) };
}

/** An audit entry about a live stream (MKT-15). */
async function auditLive(
  principal: Principal,
  request: Request,
  stream: { id: string; name: string },
  action: string,
  details?: Record<string, string>,
): Promise<void> {
  await recordAudit(principal, request, {
    orgId: principal.orgId,
    action,
    targetType: "live_stream",
    targetId: stream.id,
    targetLabel: stream.name,
    details,
  });
}

/**
 * Operations on one live stream (/:id and sub-routes). The resolve sits at
 * the top level, as in the video controller, to avoid the Elysia v1.4 bug
 * that skips resolve hooks inside group callbacks.
 */
const liveStreamItemController = new Elysia({
  prefix: "/:id",
  name: "live-stream-item-controller",
})
  // Live streaming is off unless LIVE_ENABLED is set: every route then answers 404, before any auth check.
  .onBeforeHandle(function requireLiveEnabled({ status }) {
    return liveSettings.enabled ? undefined : status(404, FEATURE_OFF);
  })
  .use(accessControl)
  .guard({ principal: true, requireFullLibrary: true, params: LiveStreamIdParam })
  .resolve(async ({ params, principal, status }) => {
    const liveStream = await LiveStreamService.get(params.id, principal.orgId);
    if (!liveStream) return status(404, { error: "Live stream not found" });
    return { liveStream };
  })

  .get(
    "/",
    async function getLiveStream({ liveStream, status }) {
      const [stream] = await withActivity([liveStream]);
      return stream ?? status(404, { error: "Live stream not found" });
    },
    {
      detail: operation("Live Streams", "Get a live stream", {
        description: "The stream's settings and status. The stream key is never returned here.",
      }),
      response: { 200: LiveStreamWithActivityResponse, 404: ErrorResponse },
    },
  )

  .patch(
    "/",
    async function updateLiveStream({ liveStream, body, principal, request, status }) {
      const result = await LiveStreamService.update(liveStream, body);
      if (!result.ok) return status(400, { error: result.error });
      await auditLive(principal, request, liveStream, "live_stream.updated", {
        changed: Object.keys(body).toSorted().join(","),
      });
      // A name or visibility change reaches viewers at once.
      await invalidatePlayable(liveStream.playbackId);
      await emitLiveStreamEvent("live_stream.updated", liveStream.id);
      return result.stream;
    },
    {
      detail: operation("Live Streams", "Update a live stream", {
        description:
          "Change the name, folder, visibility, mode, latency, reconnect window, DVR window, recording, live captions, WebRTC playback, `externalId` or `passthrough`. Mode, latency, DVR, recording and live caption changes apply from the next session; WebRTC playback from the next viewer. 400 when `dvrWindowSeconds` is over the organization's DVR limit (`LIVE_DVR_MAX_SECONDS` unless an instance administrator set its own), when turning live captions on without a speech-to-text provider, or when the stream would have both live captions and `latency: low`. Sends `live_stream.updated`.",
      }),
      body: UpdateLiveStreamBody,
      response: { 200: LiveStreamResponse, 400: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/",
    async function deleteLiveStream({ liveStream, principal, request, status }) {
      const result = await LiveStreamService.delete(liveStream);
      if (!result) return status(404, { error: "Live stream not found" });
      await auditLive(principal, request, liveStream, "live_stream.deleted");
      await invalidatePlayable(result.deleted.playbackId);
      if (result.endedSession) {
        await signalLiveEndedBestEffort(result.endedSession.id);
        // No video for a deleted stream's last session: the worker only deletes its recorded segments.
        await queueRecordingBestEffort(result.endedSession, { withVideo: false });
        await emitLiveSessionEnded(result.endedSession, result.deleted);
      }
      // Recordings not saved yet go with their sessions: no draft is left behind.
      await discardRecordingVideos(result.unsavedRecordings);
      await emitLiveStreamDeleted(result.deleted);
      return { status: "deleted" as const, id: liveStream.id };
    },
    {
      detail: operation("Live Streams", "Delete a live stream", {
        description:
          "Deletes the stream and its session history; saved recordings stay in the library as videos. A live session is ended first (`live_session.ended`, reason `deleted`) and its recording is discarded, as are recordings not saved yet (their draft videos are deleted, with `video.deleted`). Sends `live_stream.deleted`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: { 200: DeleteLiveStreamResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .get(
    "/health",
    async function getLiveStreamHealth({ liveStream }) {
      if (!isLive(liveStream.status)) {
        return { status: liveStream.status, health: null, framesInError: null, bitrateHistory: [] };
      }
      const [health, framesInError, bitrateHistory] = await Promise.all([
        readLiveStreamHealth(liveStream.id),
        readFramesInError(liveStream),
        readBitrateHistory(liveStream.id),
      ]);
      return { status: liveStream.status, health, framesInError, bitrateHistory };
    },
    {
      detail: operation("Live Streams", "Get a live stream's health", {
        description:
          "What the encoder sends while the stream is live: resolution, frame rate, video bitrate and keyframe interval, measured from a few seconds of its video every 10 seconds or so, with the frames the ingest server could not read and the bitrate over the last 10 minutes. `health` is null when the stream is not live and for the first seconds of a session.",
      }),
      response: { 200: LiveStreamHealthResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/upload-test",
    async function testUploadSpeed({ body, principal, status }) {
      if (!(await liveUploadTestRateLimiter.isAllowed(`${principal.orgId}:${principal.userId ?? "key"}`))) {
        return status(429, { error: "Too many speed tests. Try again in a minute." });
      }
      return { bytes: body.file.size };
    },
    {
      detail: operation("Live Streams", "Test the upload speed", {
        description:
          "Takes a file of up to 2 MB and throws it away, answering with its size: a client times the request to estimate its upload speed before going live from a browser. 12 a minute per member. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: UploadTestBody,
      response: {
        200: UploadTestResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )

  .post(
    "/playback-token",
    async function createLiveStreamPlaybackToken({ liveStream, body, status }) {
      const lifetime = playbackTokenTtl(
        body?.ttlSeconds,
        (await resolveOrgDefaults(liveStream.orgId)).playbackTokenTtlSeconds,
      );
      if (!lifetime.ok) return status(400, { error: lifetime.error });
      const { token, expiresAt } = await signPlaybackToken(liveStream.playbackId, lifetime.ttlSeconds);
      return { token, expiresAt: expiresAt.toISOString() };
    },
    {
      detail: operation("Live Streams", "Create a playback token", {
        description:
          "Mint a short-lived JWT for watching a `signed` (private) live stream. Pass it as `?token=` on every playback URL, exactly as for signed videos. The lifetime defaults to the organization's `playbackTokenTtlSeconds` setting (else the server's `PLAYBACK_TOKEN_DEFAULT_TTL_SECONDS`, one hour) and is at most the server's `PLAYBACK_TOKEN_MAX_TTL_SECONDS` (seven days unless changed).",
      }),
      body: PlaybackTokenBody,
      response: { 200: PlaybackTokenResponse, 400: ErrorResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/publish-token",
    async function createLiveStreamPublishToken({ liveStream, body, status }) {
      if (liveStream.status === "disabled") return status(409, { error: "The live stream is disabled" });
      if (liveStream.mode === "passthrough") return status(409, { error: WEBRTC_NEEDS_STANDARD.error });
      // The offer goes to the stream's own ingest server, through the API: that server needs WebRTC.
      if (ingestServerOf(liveStream).webrtcUrl === null) {
        return status(409, { error: "This server does not take WebRTC publishing" });
      }
      const ttlSeconds = body?.ttlSeconds ?? PUBLISH_TOKEN_DEFAULT_TTL_SECONDS;
      const { token, expiresAt } = await signPublishToken(liveStream.id, liveStream.streamKeyHash, ttlSeconds);
      return {
        token,
        expiresAt: expiresAt.toISOString(),
        // The API's WHIP route, which forwards the offer to the stream's own ingest server.
        whipUrl: whipUrl(liveStream.id),
        iceServers: iceServersFor(liveSettings.webrtc.iceServers, liveStream.id, TURN_CREDENTIAL_TTL_SECONDS),
      };
    },
    {
      detail: operation("Live Streams", "Create a publish token", {
        description:
          "Mint a short-lived JWT for going live over WebRTC (WHIP) without the stream key, from a browser or any WHIP client. POST the SDP offer to `whipUrl` with `Authorization: Bearer <token>` and `Content-Type: application/sdp`; the answer comes back as `201` with the session URL in `Location` (send `DELETE` there to stop). The token only publishes to this stream, only over WebRTC, and only starts sessions until it expires (default 5 minutes); resetting the stream key voids it. RTMP and SRT keep using the stream key. Only `standard` streams take WebRTC: browsers send Opus audio (and maybe VP8 video), which the quality ladder re-encodes but passthrough cannot copy into HLS. 409 when the stream is disabled or in passthrough mode, or when its live server does not take WebRTC (`MEDIAMTX_WEBRTC_URL`, or `webrtcPort` in `LIVE_INGEST_SERVERS`). Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      body: PublishTokenBody,
      response: {
        200: PublishTokenResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  .post(
    "/reset-stream-key",
    async function resetStreamKey({ liveStream, principal, request }) {
      const reset = await LiveStreamService.resetStreamKey(liveStream);
      await auditLive(principal, request, liveStream, "live_stream.key_reset");
      return reset;
    },
    {
      detail: operation("Live Streams", "Reset the stream key", {
        description:
          "Replaces the stream key and returns the new one, once. The old key stops working for new connections at once; an encoder already streaming is not cut off. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: { 200: LiveStreamWithKeyResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/disable",
    async function disableLiveStream({ liveStream, principal, request, status }) {
      const result = await moveTo(liveStream.id, principal.orgId, "disabled", "disabled");
      if (result.ok) await auditLive(principal, request, liveStream, "live_stream.disabled");
      return result.ok ? result.stream : status(result.code, { error: result.error });
    },
    {
      detail: operation("Live Streams", "Disable a live stream", {
        description:
          "The stream refuses encoders until it is enabled. A live session is ended (`live_session.ended`, reason `disabled`). Sends `live_stream.disabled`; does nothing on a disabled stream. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: MOVE_RESPONSES,
    },
  )

  .post(
    "/enable",
    async function enableLiveStream({ liveStream, principal, request, status }) {
      if (liveStream.status !== "disabled") return presentLiveStream(liveStream);
      const result = await moveTo(liveStream.id, principal.orgId, "idle", "disconnected");
      if (result.ok) await auditLive(principal, request, liveStream, "live_stream.enabled");
      return result.ok ? result.stream : status(result.code, { error: result.error });
    },
    {
      detail: operation("Live Streams", "Enable a live stream", {
        description:
          "A disabled stream becomes `idle` and accepts encoders again. Sends `live_stream.idle`; does nothing on a stream that is not disabled. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: MOVE_RESPONSES,
    },
  )

  .post(
    "/complete",
    async function completeLiveStream({ liveStream, principal, status }) {
      if (!isLive(liveStream.status)) return status(409, { error: `The live stream is ${liveStream.status}` });
      const result = await moveTo(liveStream.id, principal.orgId, "idle", "completed");
      if (!result.ok) return status(result.code, { error: result.error });
      // The encoder goes now, and its automatic reconnect does not open a new session right away (LIVE-25).
      await startCompleteCooldown(liveStream.id);
      await disconnectPublisherBestEffort(liveStream.id);
      return result.stream;
    },
    {
      detail: operation("Live Streams", "End the current session", {
        description:
          "Ends the live session now, without waiting for the encoder or the reconnect window: the stream becomes `idle`, its recording is finished and the encoder is disconnected. For 30 seconds the stream refuses a new session, so an encoder that reconnects on its own does not start one; to keep it off longer, disable the stream. Sends `live_session.ended` (reason `completed`) and `live_stream.idle`. 409 when the stream is not live. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      response: MOVE_RESPONSES,
    },
  )

  .get(
    "/sessions",
    async function listLiveSessions({ liveStream, query, status }) {
      const cursor = query.cursor === undefined ? undefined : decodeListCursor(query.cursor, "lss");
      if (cursor === null) return status(400, { error: "Invalid cursor" });
      return LiveStreamService.listSessions(liveStream.id, { limit: query.limit ?? 20, cursor });
    },
    {
      detail: operation("Live Streams", "List a live stream's sessions", {
        description:
          "Each time the stream went live, newest first: when it started and ended, why it ended, and the video its recording became. Pass the previous response's `nextCursor` as `cursor` for the next page.",
      }),
      query: ListLiveSessionsQuery,
      response: { 200: LiveSessionListResponse, 400: ErrorResponse, 404: ErrorResponse },
    },
  );

/** Live streams: collection routes, plus the item controller for one stream. */
export const liveStreamController = new Elysia({
  prefix: "/live-streams",
  name: "live-stream-controller",
})
  // Live streaming is off unless LIVE_ENABLED is set: every route then answers 404, before any auth check.
  .onBeforeHandle(function requireLiveEnabled({ status }) {
    return liveSettings.enabled ? undefined : status(404, FEATURE_OFF);
  })
  .use(accessControl)
  .guard({ principal: true, requireFullLibrary: true })

  .get(
    "/",
    async function listLiveStreams({ query, principal, status }) {
      const sort = query.sort ?? "newest";
      const decode = sort === "state" ? decodeRankedCursor : decodeListCursor;
      const cursor = query.cursor === undefined ? undefined : decode(query.cursor, "ls");
      if (cursor === null) return status(400, { error: "Invalid cursor" });
      const page = query.page ?? 1;
      const limit = query.limit ?? 10;
      const result = await LiveStreamService.list(principal.orgId, {
        page,
        limit,
        sort,
        cursor,
        status: query.status,
        live: query.live,
        q: query.q?.trim() || undefined,
        folderId: query.folderId,
        externalId: query.externalId,
        createdAfter: query.createdAfter === undefined ? undefined : new Date(query.createdAfter),
        createdBefore: query.createdBefore === undefined ? undefined : new Date(query.createdBefore),
      });
      return { page, limit, ...result };
    },
    {
      detail: operation("Live Streams", "List live streams", {
        description:
          "Newest first, or by state with `sort=state`. Filter by `status`, `live=true`, `q` (part of the name), `folderId`, `externalId`, `createdAfter` and `createdBefore` (both exclusive). Page with `page`, or pass the previous response's `nextCursor` as `cursor`.",
      }),
      query: ListLiveStreamsQuery,
      response: { 200: LiveStreamListResponse, 400: ErrorResponse },
    },
  )

  .get(
    "/limits",
    async function getLiveStreamLimits({ principal }) {
      const limits = await resolveOrgLimits(principal.orgId);
      return {
        dvrMaxSeconds: limits.liveDvrMaxSeconds,
        maxLiveStreams: limits.maxLiveStreams,
        maxSimulcastTargets: limits.maxSimulcastTargets,
      };
    },
    {
      detail: operation("Live Streams", "Get the live stream limits", {
        description:
          "The limits on this organization's live streams: the longest DVR window a stream may set, how many streams the organization may have and how many simulcast targets each may have. The server's values, unless an instance administrator set the organization its own.",
      }),
      response: { 200: LiveStreamLimitsResponse },
    },
  )

  .post(
    "/",
    async function createLiveStream({ body, principal, request, status }) {
      const result = await LiveStreamService.create(principal.orgId, principal.userId, body);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditLive(principal, request, result.stream, "live_stream.created");
      await emitLiveStreamEvent("live_stream.created", result.stream.id);
      return result.stream;
    },
    {
      detail: operation("Live Streams", "Create a live stream", {
        description:
          "Creates an `idle` stream and returns its stream key, once. Sends `live_stream.created`. 400 when `dvrWindowSeconds` is over the organization's DVR limit (`LIVE_DVR_MAX_SECONDS` unless an instance administrator set its own), when `liveCaptions` is on and no speech-to-text provider is configured, or with both `liveCaptions` and `latency: low`; 409 when the organization already has its maximum of streams (`LIVE_MAX_STREAMS_PER_ORG` unless an instance administrator set its own), or the same `Idempotency-Key` is still running. Send an `Idempotency-Key` header to make retries safe: the same key and body within 24 hours returns the first response.",
      }),
      idempotent: true,
      body: CreateLiveStreamBody,
      response: { 200: LiveStreamWithKeyResponse, 400: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse },
    },
  )

  // Before the item controller: `/:id/simulcast-targets/...` has its own routes and params.
  .use(simulcastTargetController)
  .use(liveStreamItemController);
