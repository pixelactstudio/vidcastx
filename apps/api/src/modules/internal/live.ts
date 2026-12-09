import { Elysia, t } from "elysia";

import { env } from "../../env";
import { liveStreamIdFromPath } from "../../live/ingest";
import { authorizeIngest } from "../../live/ingest-auth";
import { syncLiveStream } from "../../live/ingest-sync";
import { MediaMtxError, mediaMtx } from "../../live/mediamtx";
import { liveSettings } from "../../live/settings";
import { resolveClientIp } from "./client-ip";
import { ErrorResponse } from "./model";
import { liveAuthRateLimiter } from "./rate-limiter";

/**
 * MediaMTX's authentication request (`authMethod: http`). Only the fields the
 * decision needs are declared; the password (a stream key or the reader
 * secret), the token (a WHIP publish token) and the query are never logged.
 */
const LiveAuthBody = t.Object({
  action: t.String(),
  path: t.String(),
  user: t.Optional(t.String()),
  password: t.Optional(t.String()),
  /** A bearer token: WHIP clients send their publish token as `Authorization: Bearer`. */
  token: t.Optional(t.String()),
  /** The encoder's address as MediaMTX saw it. */
  ip: t.Optional(t.String()),
  protocol: t.Optional(t.String()),
});

/** What MediaMTX's `runOnOnline` / `runOnOffline` hooks send. */
const LiveEventBody = t.Object({
  path: t.String({ minLength: 1 }),
  event: t.Optional(t.Union([t.Literal("online"), t.Literal("offline")])),
});

const LiveEventResponse = t.Object({
  outcome: t.Union([
    t.Literal("connected"),
    t.Literal("disconnected"),
    t.Literal("idle"),
    t.Literal("kicked"),
    t.Literal("unchanged"),
  ]),
});

/**
 * Endpoints MediaMTX calls (`/api/internal/live/*`). They take no bearer
 * token: MediaMTX cannot send one. The key check is rate limited, and hook
 * events are only hints: the API reads the path's real state from MediaMTX's
 * control API, so a forged event changes nothing.
 */
export const internalLiveController = new Elysia({ prefix: "/live", name: "internal-live-controller" })
  // POST /internal/live/auth — may this encoder (stream key) or WHIP client (publish token) publish, or this reader read?
  .post(
    "/auth",
    async function authorizeLiveIngest({ body, status, request, server }) {
      const clientIp = resolveClientIp({
        socketIp: server?.requestIP(request)?.address,
        forwardedFor: request.headers.get("x-forwarded-for"),
        realIp: request.headers.get("x-real-ip"),
        trustProxy: env.TRUST_PROXY,
      });
      // The caller (MediaMTX, or anyone calling directly) and the encoder it reports.
      const limitKey = `${clientIp}|${body.ip ?? ""}`;
      if (liveAuthRateLimiter.isLimited(limitKey)) {
        console.warn(`[live] Ingest auth rate limit exceeded for ${limitKey}`);
        return status(429, { error: "Too many requests. Try again later." });
      }

      const user = body.user ?? "";
      const password = body.password ?? "";
      const token = body.token ?? "";
      const decision = await authorizeIngest({
        action: body.action,
        path: body.path,
        user,
        password,
        token,
        protocol: body.protocol ?? "",
      });
      if (decision.allowed) return { allowed: true as const };

      // Count refusals that presented credentials. MediaMTX first asks without any (RTSP readers),
      // which is the protocol's normal challenge, not a guess.
      if (user !== "" || password !== "" || token !== "") liveAuthRateLimiter.record(limitKey);
      console.warn(`[live] Refused ${body.action} on ${body.path} from ${body.ip ?? "unknown"}: ${decision.error}`);
      const refusal = { error: decision.error };
      return decision.status === 401 ? status(401, refusal) : status(403, refusal);
    },
    {
      body: LiveAuthBody,
      response: {
        200: t.Object({ allowed: t.Literal(true) }),
        401: ErrorResponse,
        403: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )

  // POST /internal/live/events — MediaMTX reports a path online or offline.
  .post(
    "/events",
    async function receiveLiveIngestEvent({ body, status }) {
      if (!liveSettings.enabled) return status(404, { error: "Not found" });
      const liveStreamId = liveStreamIdFromPath(body.path);
      if (liveStreamId === null) return status(400, { error: "Not a live stream path" });

      try {
        return { outcome: await syncLiveStream(liveStreamId, mediaMtx()) };
      } catch (error) {
        if (!(error instanceof MediaMtxError)) throw error;
        // The reconciliation cron catches up once MediaMTX answers again.
        console.error(`[live] Could not check ${body.path} with MediaMTX`, error);
        return status(503, { error: "MediaMTX is unavailable" });
      }
    },
    {
      // The hook's wget may label the JSON body as a form; it is always JSON.
      parse: "json",
      body: LiveEventBody,
      response: { 200: LiveEventResponse, 400: ErrorResponse, 404: ErrorResponse, 503: ErrorResponse },
    },
  );
