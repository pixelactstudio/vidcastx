import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { authEnv } from "@vidcastx/auth/env";
import { env as databaseEnv } from "@vidcastx/database/env";
import { env as redisEnv } from "@vidcastx/redis/env";
import { env as storageEnv } from "@vidcastx/storage/env";

import { isIceServerUrl, parseIceServerUrls } from "./live/ice-servers";
import { IngestServersSchema } from "./live/ingest-servers";

export const env = createEnv({
  extends: [databaseEnv, redisEnv, storageEnv, authEnv()],

  server: {
    PORT: z.coerce.number().default(3001),
    JWT_SECRET: z.string(),
    // Shared secret the internal workers (transcoder, live worker) use to authenticate against /internal.
    TRANSCODER_SECRET: z.string(),
    // Public base URL of this API (no trailing slash), used to build playback URLs.
    API_PUBLIC_URL: z.url().transform((url) => url.replace(/\/+$/, "")),
    // Public base URL of the web app (no trailing slash), used for watch links handed out by the MCP server.
    // Defaults to the first of TRUSTED_ORIGINS.
    APP_URL: z
      .url()
      .transform((url) => url.replace(/\/+$/, ""))
      .optional(),
    // HMAC secret for signed-playback JWTs (`?token=` on /v1/playback).
    PLAYBACK_SIGNING_SECRET: z.string().min(32),
    // How players get video segments. `presigned` (default): short-lived storage URLs, nothing to set up.
    // `cdn`: stable URLs on PLAYBACK_CDN_URL, a CDN whose origin is this API (see the CDN docs page).
    PLAYBACK_DELIVERY: z.enum(["presigned", "cdn"]).default("presigned"),
    // The CDN's address (scheme and host only); it forwards /api/v1/playback/* to API_PUBLIC_URL unchanged.
    PLAYBACK_CDN_URL: z.url().optional(),
    // How the CDN checks access to signed videos' segments. `none` (default): signed videos keep presigned
    // segments and are never cached. `token`: the edge verifies the playback token (Cloudflare Worker,
    // nginx auth_request). `bunny`: Bunny token authentication with PLAYBACK_CDN_BUNNY_TOKEN_KEY.
    PLAYBACK_CDN_EDGE_AUTH: z.enum(["none", "token", "bunny"]).default("none"),
    // The pull zone's token authentication key (Bunny: Security → Token authentication).
    PLAYBACK_CDN_BUNNY_TOKEN_KEY: z.string().min(16).optional(),
    // Lifetime of presigned segment, caption and storyboard URLs in seconds (default 2 h, at most 7 days, the SigV4
    // limit). For a signed video they never outlive the viewer's playback token.
    PLAYBACK_SEGMENT_URL_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(7 * 24 * 60 * 60)
      .default(2 * 60 * 60),
    // Playback tokens: lifetime when the request names none (default 1 h), and the longest one may ask for
    // (default 7 days, at most 1 year). Share links in the dashboard are playback tokens too.
    PLAYBACK_TOKEN_DEFAULT_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .default(60 * 60),
    PLAYBACK_TOKEN_MAX_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(365 * 24 * 60 * 60)
      .default(7 * 24 * 60 * 60),
    // A viewer counts as one view per video within this many seconds (default 30 min).
    PLAYBACK_VIEW_DEDUPE_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .default(30 * 60),
    // Set to true only behind a reverse proxy you control: the rate limiter then
    // trusts the proxy's X-Forwarded-For instead of the socket address.
    TRUST_PROXY: z.stringbool().default(false),
    // A video stuck in dispatched/processing for this long is re-queued by the reaper.
    STALE_JOB_TIMEOUT_MINUTES: z.coerce.number().int().min(1).default(180),
    // Re-queues before a stuck video is marked failed.
    STALE_JOB_MAX_REQUEUES: z.coerce.number().int().min(0).default(2),
    // Transcodes one organization may have active (dispatched or processing) at once. Workers still cap the total.
    MAX_TRANSCODES_PER_ORG: z.coerce.number().int().min(1).default(2),
    // Live streaming (off by default): with it off, /v1/live-streams answers 404.
    LIVE_ENABLED: z.stringbool().default(false),
    // Live streams one organization may have (idle or live).
    LIVE_MAX_STREAMS_PER_ORG: z.coerce.number().int().min(1).default(10),
    // Longest DVR window a live stream may ask for, in seconds (default 4 h). 0 turns DVR off for every stream.
    // The live worker keeps that much of each stream on disk: plan for its bitrate times this.
    LIVE_DVR_MAX_SECONDS: z.coerce
      .number()
      .int()
      .min(0)
      .max(24 * 3600)
      .default(4 * 3600),
    // MediaMTX's control API (internal network only): the API checks hook events against it and reconciles.
    MEDIAMTX_API_URL: z
      .url()
      .default("http://mediamtx:9997")
      .transform((url) => url.replace(/\/+$/, "")),
    // MediaMTX's HLS server (internal network only): low-latency streams play from it, through the API.
    // Read with LIVE_READ_SECRET, which MediaMTX takes as its CDN secret (MTX_HLSCDNSECRET).
    MEDIAMTX_HLS_URL: z
      .url()
      .default("http://mediamtx:8888")
      .transform((url) => url.replace(/\/+$/, "")),
    // MediaMTX's WebRTC (WHEP) listener on the internal network, e.g. http://mediamtx:8889. Set it to offer
    // WebRTC playback to streams that opt in (the API proxies WHEP to it); unset, every stream plays over HLS only.
    MEDIAMTX_WEBRTC_URL: z
      .url({ protocol: /^https?$/ })
      .optional()
      .transform((url) => url?.replace(/\/+$/, "")),
    // Password of the `live-worker` user, the only one allowed to read streams from MediaMTX (RTSP).
    // Unset: nobody may read.
    LIVE_READ_SECRET: z.string().min(32).optional(),
    // Ingest addresses encoders use, shown with each live stream. Default: the API's host on the standard ports.
    LIVE_RTMP_URL: z.url({ protocol: /^rtmp$/ }).optional(),
    // Set only when MediaMTX has a certificate (RTMPS on); unset, no RTMPS address is shown.
    LIVE_RTMPS_URL: z.url({ protocol: /^rtmps$/ }).optional(),
    LIVE_SRT_URL: z.url({ protocol: /^srt$/ }).optional(),
    // Optional TURN/STUN servers for browsers going live (WHIP) behind strict NAT, comma-separated
    // (turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349).
    LIVE_TURN_URLS: z
      .string()
      .optional()
      .refine((value) => parseIceServerUrls(value).every((url) => isIceServerUrl(url)), {
        message: "Each URL must start with stun:, stuns:, turn: or turns:",
      }),
    // coturn's static-auth-secret: each client then gets its own credentials that expire. Unset: none are sent.
    LIVE_TURN_SECRET: z.string().min(16).optional(),
    // More than one ingest server (MediaMTX): a JSON array of {id, internalHost, rtmpUrl, srtUrl, rtmpsUrl?,
    // rtspPort?, apiPort?, webrtcPort?, down?}. Unset: one server from MEDIAMTX_API_URL and the LIVE_*_URL addresses above.
    LIVE_INGEST_SERVERS: IngestServersSchema.optional(),
    // Encrypts simulcast targets' stream keys at rest: 32 random bytes as 64 hex characters (openssl rand -hex 32).
    // Unset: simulcast targets cannot be added. Changing it makes the stored keys unreadable (re-enter them).
    SIMULCAST_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, "64 hex characters (openssl rand -hex 32)")
      .optional(),
    // SSRF guard off-switch for simulcast targets: allow RTMP servers on loopback/private networks (local dev only).
    SIMULCAST_ALLOW_PRIVATE_URLS: z.stringbool().default(false),
    // SSRF guard off-switch: allow webhook URLs on loopback/private networks (local dev only).
    WEBHOOKS_ALLOW_PRIVATE_URLS: z.stringbool().default(false),
    // Upload from a URL (`POST /v1/videos` with `input.url`): largest source file, counted while streaming (default 10 GiB).
    INGEST_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1)
      .default(10 * 1024 ** 3),
    // Largest file a multipart or direct upload may store (default 20 GiB). Checked at init against the size
    // the client declares and at completion against the stored file, which is deleted when it is over.
    UPLOAD_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1)
      .default(20 * 1024 ** 3),
    // Authenticated /v1 requests one organization may make per minute, counted in Redis across replicas
    // (API keys and sessions together). 0 turns the limit off.
    API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(0).default(1200),
    // Direct uploads: once the browser starts its multipart upload, it has this long to finish (default 24 h,
    // 10 minutes to 7 days), even past the URL's own expiry, which is only the deadline to start.
    DIRECT_UPLOAD_TRANSFER_SECONDS: z.coerce
      .number()
      .int()
      .min(600)
      .max(7 * 24 * 60 * 60)
      .default(24 * 60 * 60),
    // Upload from a URL: fetches one API process runs at once, and fetches one organization may run at once
    // across every API process (0 = no cap), so one organization's bulk import cannot hold every slot.
    INGEST_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(3),
    INGEST_MAX_PER_ORG: z.coerce.number().int().min(0).default(2),
    // Seconds to connect and receive the response headers, per request (redirects included).
    INGEST_CONNECT_TIMEOUT_SECONDS: z.coerce.number().int().min(1).default(30),
    // Seconds for the whole fetch, body included.
    INGEST_TIMEOUT_SECONDS: z.coerce.number().int().min(1).default(3600),
    // SSRF guard off-switch: allow source URLs on loopback/private networks (local dev only).
    INGEST_ALLOW_PRIVATE_URLS: z.stringbool().default(false),
    // AI (all optional: with none set, uploads, playback and webhooks work as before).
    // Speech-to-text, any OpenAI-compatible `/audio/transcriptions` (default OpenAI).
    AI_STT_BASE_URL: z.url().optional(),
    AI_STT_API_KEY: z.string().min(1).optional(),
    AI_STT_MODEL: z.string().min(1).optional(),
    // Chapters and summary: Claude (Anthropic Messages API) or any OpenAI-compatible `/chat/completions`.
    // Unset provider: a base URL means OpenAI-compatible, ANTHROPIC_API_KEY means Anthropic.
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    // Where Claude requests go (default https://api.anthropic.com): a gateway or proxy.
    ANTHROPIC_BASE_URL: z.url().optional(),
    AI_LLM_PROVIDER: z.enum(["anthropic", "openai-compatible"]).optional(),
    // An OpenAI-compatible server for chapters and summary; never used for Claude (ANTHROPIC_BASE_URL is).
    AI_LLM_BASE_URL: z.url().optional(),
    // Optional: local servers (Ollama, vLLM) usually need no key.
    AI_LLM_API_KEY: z.string().min(1).optional(),
    AI_LLM_MODEL: z.string().min(1).optional(),
    // Embeddings for semantic search, any OpenAI-compatible `/embeddings` returning 1536 dimensions.
    AI_EMBEDDINGS_BASE_URL: z.url().optional(),
    AI_EMBEDDINGS_API_KEY: z.string().min(1).optional(),
    AI_EMBEDDINGS_MODEL: z.string().min(1).optional(),
    // Languages every transcript's captions are translated into, comma-separated BCP 47 tags (`es,fr,de`).
    // Needs the LLM; config.ts checks each tag.
    AI_CAPTION_LANGUAGES: z.string().optional(),
    // Run the AI worker in this API process (turn off on replicas that should only serve HTTP).
    AI_WORKER_ENABLED: z.stringbool().default(true),
    // Comma-separated browser origins allowed to call the API with
    // credentials (CORS) and to start/finish auth flows (Better-Auth).
    TRUSTED_ORIGINS: z
      .string()
      .transform((value) =>
        value
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url()).min(1)),
  },

  shared: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  clientPrefix: "PUBLIC_",
  client: {},

  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
