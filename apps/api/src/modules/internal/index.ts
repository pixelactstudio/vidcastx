import bearer from "@elysiajs/bearer";
import { Elysia } from "elysia";

import { scheduleVideoAi } from "../../ai/schedule";
import { env } from "../../env";
import { recordEncoding } from "../../usage/meter";
import { tryCatch } from "../../utils/try-catch";
import { MediaService } from "../v1/media/service";
import { VideoService } from "../v1/videos/service";
import { cleanUpAfterDeletedTranscode } from "../v1/videos/trash";
import { requestClientIp } from "./client-ip";
import { checkWorkerCredentials, TRANSCODER_WORKER_ID, workerSecrets } from "./credentials";
import { internalLiveController } from "./live";
import { LIVE_WORKER_ID } from "./live-sessions";
import { ErrorResponse, InternalModel, TokenResponse, UpdateStatusResponse } from "./model";
import { tokenRateLimiter } from "./rate-limiter";
import { M2M_TOKEN_TTL_SECONDS, signM2MToken, verifyM2MToken } from "./token";

// Allowed workers and their secrets: the transcoder's TRANSCODER_SECRET, the live worker's LIVE_WORKER_SECRET.
const VALID_WORKERS = workerSecrets(env, LIVE_WORKER_ID);

const ONLY_TRANSCODER = "Only the transcoder reports on videos";

/**
 * Internal Controller: Strictly for inter-service communication (M2M).
 * Isolated from BetterAuth and v1 user routes.
 *
 * Endpoints:
 * - POST /internal/token — OAuth2 Client Credentials (rate-limited per socket IP)
 * - POST /internal/live/auth, /internal/live/events — MediaMTX ingest (./live.ts)
 * - PATCH /internal/videos/:id/status — Status updates (transcoder token only)
 * - PUT /internal/videos/:id/transcode — What a running transcode found and did (transcoder token only)
 * - PUT /internal/videos/:id/storyboard — Storyboard of a ready video (transcoder token only)
 * - PUT /internal/videos/:id/static-renditions — Downloads a backfill job made (transcoder token only)
 * - PUT /internal/videos/:id/audio-tracks/:trackId — An uploaded audio track was packaged (transcoder token only)
 */
export default new Elysia({
  prefix: "/internal",
  name: "internal-controller",
})
  .use(bearer())

  // POST /internal/token — OAuth2 Client Credentials exchange
  .post(
    "/token",
    async ({ body, status, request, server }) => {
      const clientIp = requestClientIp({ request, server });

      if (!(await tokenRateLimiter.isAllowed(clientIp))) {
        console.warn(`[M2M] Rate limit exceeded for IP: ${clientIp}`);
        return status(429, { error: "Too many requests. Try again later." });
      }

      if (!checkWorkerCredentials(VALID_WORKERS, body.clientId, body.clientSecret)) {
        console.warn(`[M2M] Invalid credentials for client: ${body.clientId}`);
        return status(401, { error: "Invalid client credentials" });
      }

      console.warn(`[M2M] Granting token to: ${body.clientId}`);

      return {
        access_token: await signM2MToken(body.clientId),
        token_type: "Bearer" as const,
        expires_in: M2M_TOKEN_TTL_SECONDS,
      };
    },
    {
      body: InternalModel.token,
      response: {
        200: TokenResponse,
        401: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )

  // MediaMTX's key checks and hook events: no bearer token (see ./live.ts).
  .use(internalLiveController)

  /**
   * Protected scope: requires a valid M2M bearer token.
   * Uses resolve (not beforeHandle) so `machine` is injected into context.
   */
  .resolve(async ({ bearer, status }) => {
    if (!bearer) {
      return status(401, { error: "Missing bearer token" });
    }

    const verified = await verifyM2MToken(bearer);
    if (!verified) {
      return status(403, { error: "Invalid or expired token" });
    }

    return { machine: verified.machine };
  })

  // PATCH /internal/videos/:id/status
  .patch(
    "/videos/:id/status",
    async function updateVideoStatus({ params, body, machine, status }) {
      if (machine !== TRANSCODER_WORKER_ID) return status(403, { error: ONLY_TRANSCODER });
      console.warn(`[M2M] Status update from ${machine} for video ${params.id}`);
      const result = await VideoService.updateProcessingStatus(params.id, body.status, {
        errorReason: body.errorReason,
        duration: body.duration,
        resolution: body.resolution,
        assets: {
          thumbnailKey: body.thumbnailKey,
          previewKey: body.previewKey,
          playbackKey: body.playbackKey,
          audioKey: body.audioKey,
          storyboardKey: body.storyboardKey,
        },
        media: {
          hasVideo: body.hasVideo,
          audioTracks: body.audioTracks,
          staticRenditions: body.staticRenditions,
          encryptionKey: body.encryptionKey,
          codecs: body.codecs,
        },
      });
      // The status change recorded its webhook event in the same transaction.
      if (!result.ok) {
        if (result.code === 404) {
          const [, cleanupError] = await tryCatch(cleanUpAfterDeletedTranscode(params.id, body.status));
          if (cleanupError) console.error(`[M2M] Could not clean up after deleted video ${params.id}`, cleanupError);
        }
        return status(result.code, { error: result.error });
      }
      if (body.status === "ready") {
        // Usage is counted after the fact: a failure to count it never fails the report.
        const [, usageError] = await tryCatch(recordEncoding(params.id, body.duration));
        if (usageError) console.error(`[usage] Could not count the transcode of ${params.id}`, usageError);
        // AI is optional: a failure to plan it never fails the transcoder's report.
        // A replacement's media now belongs to the video it replaced (MKT-44): that is the one to process.
        const [, error] = await tryCatch(scheduleVideoAi(result.videoId, { trigger: "auto" }));
        if (error) console.error(`[ai] Could not schedule AI for ${result.videoId}`, error);
      }
      return { success: true };
    },
    {
      body: InternalModel.updateProcessingStatus,
      response: {
        200: UpdateStatusResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  // PUT /internal/videos/:id/transcode — details of a running transcode; the status stays as it is
  .put(
    "/videos/:id/transcode",
    async function recordVideoTranscode({ params, body, machine, status }) {
      if (machine !== TRANSCODER_WORKER_ID) return status(403, { error: ONLY_TRANSCODER });
      const result = await VideoService.recordTranscode(params.id, body);
      if (!result.ok) return status(result.code, { error: result.error });
      return { success: true };
    },
    {
      body: InternalModel.recordTranscode,
      response: {
        200: UpdateStatusResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  // PUT /internal/videos/:id/storyboard — a storyboard-only job finished; the status stays as it is
  .put(
    "/videos/:id/storyboard",
    async function recordVideoStoryboard({ params, body, machine, status }) {
      if (machine !== TRANSCODER_WORKER_ID) return status(403, { error: ONLY_TRANSCODER });
      console.warn(`[M2M] Storyboard from ${machine} for video ${params.id}`);
      const result = await VideoService.recordStoryboard(params.id, body.storyboardKey);
      if (!result.ok) return status(result.code, { error: result.error });
      return { success: true };
    },
    {
      body: InternalModel.recordStoryboard,
      response: {
        200: UpdateStatusResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  // PUT /internal/videos/:id/static-renditions — a `static_renditions` job finished (MKT-07)
  .put(
    "/videos/:id/static-renditions",
    async function recordVideoStaticRenditions({ params, body, machine, status }) {
      if (machine !== TRANSCODER_WORKER_ID) return status(403, { error: ONLY_TRANSCODER });
      const result = await MediaService.recordStaticRenditions(params.id, body.renditions);
      if (!result.ok) return status(result.code, { error: result.error });
      return { success: true };
    },
    {
      body: InternalModel.recordStaticRenditions,
      response: {
        200: UpdateStatusResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  // PUT /internal/videos/:id/audio-tracks/:trackId — an uploaded audio track was packaged, or not (MKT-09)
  .put(
    "/videos/:id/audio-tracks/:trackId",
    async function recordVideoAudioTrack({ params, body, machine, status }) {
      if (machine !== TRANSCODER_WORKER_ID) return status(403, { error: ONLY_TRANSCODER });
      const result = await MediaService.recordUploadedAudioTrack(params.id, params.trackId, body);
      if (!result.ok) return status(result.code, { error: result.error });
      return { success: true };
    },
    {
      body: InternalModel.recordAudioTrack,
      response: {
        200: UpdateStatusResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  );
