import bearer from "@elysiajs/bearer";
import { Elysia, t } from "elysia";

import { reportRecording } from "../../live/recording";
import { liveSettings } from "../../live/settings";
import { SimulcastService } from "../../live/simulcast";
import { markSessionActive, markSessionErrored } from "../../live/worker-reports";
import { ErrorResponse, UpdateStatusResponse } from "./model";
import { verifyM2MToken } from "./token";

/** The client ID the live worker authenticates with (`POST /internal/token`). */
export const LIVE_WORKER_ID = "worker-live";

const SessionParams = t.Object({ sessionId: t.String({ minLength: 1 }) });

const TargetParams = t.Object({ sessionId: t.String({ minLength: 1 }), targetId: t.String({ minLength: 1 }) });

const SimulcastTargetsResponse = t.Object({
  /** The session is over: stop forwarding to every target. */
  ended: t.Boolean(),
  targets: t.Array(
    t.Object({
      id: t.String(),
      /** Server URL with the stream key: never log it. */
      publishUrl: t.String(),
      /** The key alone, so the worker can scrub it from FFmpeg's output. */
      streamKey: t.String(),
      /** Counted up on each reconnect request: a change makes the worker restart the forwarder (KNOWN-05). */
      reconnects: t.Integer({ minimum: 0 }),
    }),
  ),
});

const TargetStatusBody = t.Object({
  status: t.Union([
    t.Literal("idle"),
    t.Literal("starting"),
    t.Literal("live"),
    t.Literal("retrying"),
    t.Literal("failed"),
  ]),
  /** Why the last attempt failed (retrying, failed), the stream key already removed. */
  error: t.Optional(t.String({ maxLength: 1000 })),
});

const ErroredBody = t.Object({
  /** Why the worker gave up, for the API's log (never shown to customers). */
  reason: t.String({ minLength: 1, maxLength: 1000 }),
});

/** The recording is in its video's `raw/` key, or the worker gave up on it. */
const RecordingBody = t.Union([
  t.Object({ videoId: t.String({ minLength: 1 }), outcome: t.Literal("uploaded") }),
  t.Object({
    videoId: t.String({ minLength: 1 }),
    outcome: t.Literal("failed"),
    /** Why, for the API's log (never shown to customers). */
    reason: t.String({ minLength: 1, maxLength: 1000 }),
  }),
]);

/**
 * Reports from the live worker (`workers/live`) about a live session:
 *
 * - `POST /internal/live/sessions/:sessionId/active` — the first segments exist; the stream turns `active`.
 * - `POST /internal/live/sessions/:sessionId/errored` — FFmpeg kept failing; the session ends with reason `error`.
 * - `GET /internal/live/sessions/:sessionId/simulcast-targets` — where to forward the session, keys in clear.
 * - `POST /internal/live/sessions/:sessionId/simulcast-targets/:targetId/status` — a target's forwarding status.
 * - `POST /internal/live/sessions/:sessionId/recording` — the ended session's recording was uploaded (its video
 *   is queued for transcoding) or could not be saved (its video fails).
 *
 * Only the live worker's M2M token is accepted, and only while live streaming is on.
 */
export default new Elysia({ prefix: "/internal/live/sessions", name: "internal-live-sessions" })
  .use(bearer())
  .resolve(async function authenticateLiveWorker({ bearer, status }) {
    if (!liveSettings.enabled) return status(404, { error: "Not found" });
    if (!bearer) return status(401, { error: "Missing bearer token" });

    const verified = await verifyM2MToken(bearer);
    if (!verified) return status(403, { error: "Invalid or expired token" });
    if (verified.machine !== LIVE_WORKER_ID) return status(403, { error: "Only the live worker reports on sessions" });
    return { machine: verified.machine };
  })
  .post(
    "/:sessionId/active",
    async function markLiveSessionActive({ params, status }) {
      const result = await markSessionActive(params.sessionId);
      if (!result.ok) return status(result.code, { error: result.error });
      return { success: true };
    },
    {
      params: SessionParams,
      response: {
        200: UpdateStatusResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )
  .post(
    "/:sessionId/errored",
    async function markLiveSessionErrored({ params, body, status }) {
      const result = await markSessionErrored(params.sessionId, body.reason);
      if (!result.ok) return status(result.code, { error: result.error });
      return { success: true };
    },
    {
      params: SessionParams,
      body: ErroredBody,
      response: {
        200: UpdateStatusResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )
  .get(
    "/:sessionId/simulcast-targets",
    async function listSessionSimulcastTargets({ params, status }) {
      const result = await SimulcastService.targetsForSession(params.sessionId);
      if (!result.ok) return status(result.code, { error: result.error });
      return { ended: result.ended, targets: result.targets };
    },
    {
      params: SessionParams,
      response: { 200: SimulcastTargetsResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )
  .post(
    "/:sessionId/simulcast-targets/:targetId/status",
    async function reportSimulcastTargetStatus({ params, body, status }) {
      const result = await SimulcastService.reportTargetStatus(
        params.sessionId,
        params.targetId,
        body.status,
        body.error ?? null,
      );
      if (!result.ok) return status(result.code, { error: result.error });
      return { success: true };
    },
    {
      params: TargetParams,
      body: TargetStatusBody,
      response: {
        200: UpdateStatusResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )
  .post(
    "/:sessionId/recording",
    async function reportLiveRecording({ params, body, status }) {
      const { videoId, ...report } = body;
      const result = await reportRecording(params.sessionId, videoId, report);
      if (!result.ok) return status(result.code, { error: result.error });
      return { success: true };
    },
    {
      params: SessionParams,
      body: RecordingBody,
      response: {
        200: UpdateStatusResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  );
