import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";

import { unstorableTextState } from "@vidcastx/database/utils/errors";

import { stampAuthClientIp } from "./auth/client-ip";
import { auth } from "./auth/server";
import { env } from "./env";
import { MAINTENANCE_RESPONSE, refusedByMaintenance } from "./lib/maintenance";
import { requestIdOf } from "./lib/request-id";
import { apiSecurityHeaders } from "./lib/security-headers";
import { authProvidersController } from "./modules/config";
import { healthController } from "./modules/health";
import { refusePublicInternalCalls } from "./modules/internal/network-guard";
import { mcpController } from "./modules/mcp";
import { answerPlaybackPreflight, answerSegmentHead } from "./modules/v1/playback";
import { answerDirectUploadPreflight } from "./modules/v1/uploads";
import { answerWhipPreflight } from "./modules/v1/whip";
import { apiRouter } from "./router";

/**
 * The HTTP application without process concerns (listening, cron, tracing).
 * `index.ts` wraps it for production; tests drive it via `app.handle()`.
 */
const securityHeaders = apiSecurityHeaders(env.API_PUBLIC_URL);

export const app = new Elysia({ name: "api-app" })
  // First, so early answers (preflights, segment HEAD), errors and the mounted auth handler carry them too.
  .onRequest(function addSecurityHeaders({ set }) {
    Object.assign(set.headers, securityHeaders);
  })
  // Every response carries the request's ID, which the error log quotes, so a caller can point support at one request.
  .onRequest(function tagRequest({ request, set }) {
    set.headers["x-request-id"] = requestIdOf(request);
  })
  // Workers and MediaMTX reach /api/internal over a private network; the internet never needs it.
  .onRequest(refusePublicInternalCalls)
  // Better Auth rate-limits sign-in on this address; a client cannot choose it.
  .onRequest((context) => {
    stampAuthClientIp(context);
  })
  // Before CORS: public view reporting and WebRTC playback answer their preflight for every origin.
  .onRequest(answerPlaybackPreflight)
  // Likewise, a direct upload answers its preflight for its own `corsOrigin` only.
  .onRequest(answerDirectUploadPreflight)
  // WHIP clients on any site post offers with a bearer publish token.
  .onRequest(answerWhipPreflight)
  // Segment HEAD reads only the file's headers (Elysia would run the GET and read the whole body).
  .onRequest(answerSegmentHead)
  .use(
    cors({
      origin: env.TRUSTED_ORIGINS,
      methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"],
      // X-Captcha-Response carries the captcha answer on sign-up, sign-in and password reset.
      // Idempotency-Key makes a create safe to retry (API-21).
      allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Captcha-Response", "Idempotency-Key"],
      exposeHeaders: ["Idempotent-Replayed"],
      credentials: true,
      maxAge: 300,
    }),
  )
  // After CORS, so a browser can read the refusal. Playback views (a write) also pause.
  .onRequest(function refuseChangesInMaintenance({ request, set }) {
    if (!refusedByMaintenance(request.method, new URL(request.url).pathname)) return;
    set.status = 503;
    set.headers["retry-after"] = "300";
    return MAINTENANCE_RESPONSE;
  })
  // Centralized error handling — registered before routes so it catches all of them
  .onError(({ code, error, request, status }) => {
    // Schema validation failed (body, query, params, headers)
    if (code === "VALIDATION") {
      const first =
        "all" in error && Array.isArray(error.all) ? (error.all[0] as { message?: string } | undefined) : undefined;
      return status(400, { error: first?.message ?? "Validation failed" });
    }

    // Body could not be parsed (malformed JSON, wrong content-type, etc.)
    if (code === "PARSE") {
      return status(400, { error: "Could not parse request body" });
    }

    // No route matched
    if (code === "NOT_FOUND") {
      return status(404, { error: "Endpoint not found" });
    }

    // Text the database cannot store (a NUL byte in any string field): the client's input is at fault, not the server
    const unstorable = unstorableTextState(error);
    if (unstorable) {
      console.warn(`[API] Rejected text the database cannot store (SQLSTATE ${unstorable})`);
      return status(400, { error: "Request contains characters that cannot be stored, such as a null byte" });
    }

    // Anything else is unexpected — log it and return a generic 500
    console.error(`[API Error] request ${requestIdOf(request)}`, code, error);
    return status(500, { error: "Internal server error" });
  })
  .use(healthController)
  .use(authProvidersController)
  .use(mcpController)
  .use(apiRouter)
  .mount(auth.handler);
