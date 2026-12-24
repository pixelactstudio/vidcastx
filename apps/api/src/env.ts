import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { authEnv, signingSecret } from "@vidcastx/auth/env";
import { env as databaseEnv } from "@vidcastx/database/env";
import { withFileSecrets } from "@vidcastx/env-files";
import { DEFAULT_MAX_UPLOAD_BYTES } from "@vidcastx/media-formats";
import { env as redisEnv } from "@vidcastx/redis/env";
import { env as storageEnv } from "@vidcastx/storage/env";

import { isCidrList } from "./lib/cidr";
import { LOG_LEVELS } from "./lib/request-logger";
import { parseApiRoles } from "./lib/roles";
import { isIceServerUrl, parseIceServerUrls } from "./live/ice-servers";
import { IngestServersSchema } from "./live/ingest-servers";

/** Production refuses short and example signing secrets; development and tests take any value. */
const production = process.env.NODE_ENV === "production";

export const env = createEnv({
  extends: [databaseEnv, redisEnv, storageEnv, authEnv()],

  server: {
    PORT: z.coerce.number().default(3001),
    // Signs the workers' tokens for /internal (openssl rand -hex 32; at least 32 characters in production).
    JWT_SECRET: signingSecret(production),
    // Secret the transcoder uses to get a token for /internal (openssl rand -hex 32).
    TRANSCODER_SECRET: signingSecret(production),
    // Secret the live worker uses to get a token for /internal. Unset: it shares TRANSCODER_SECRET. Set it
    // when the live worker runs on another machine, so that machine never holds the transcoder's secret.
    LIVE_WORKER_SECRET: signingSecret(production).optional(),
    // Refuse /api/internal (worker tokens and reports, MediaMTX hooks) from public addresses. Turn off only
    // when a worker must reach the API over the internet; then keep TRANSCODER_SECRET long and private.
    INTERNAL_PRIVATE_ONLY: z.stringbool().default(true),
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
    // The secret PLAYBACK_SIGNING_SECRET replaced: tokens it signed keep playing until they expire, so the
    // secret can be rotated without an outage. Unset it once the longest token lifetime has passed.
    PLAYBACK_SIGNING_SECRET_PREVIOUS: z.string().min(32).optional(),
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
    // Addresses and CIDR ranges of your proxies and CDN, comma-separated (172.16.0.0/12,173.245.48.0/20).
    // Only a peer inside them is believed; X-Forwarded-For is walked from the right past every one of them.
    // Replaces TRUST_PROXY when set.
    TRUSTED_PROXIES: z
      .string()
      .optional()
      .refine((value) => value === undefined || isCidrList(value), {
        message: "Each entry must be an IP address or a CIDR range",
      }),
    // A header your proxy or CDN sets to the client's address (CF-Connecting-IP, True-Client-IP), read
    // before X-Forwarded-For, and only from a trusted peer.
    CLIENT_IP_HEADER: z
      .string()
      .regex(/^[A-Za-z0-9-]+$/, "A header name")
      .transform((name) => name.toLowerCase())
      .optional(),
    // A header your proxy or CDN puts the client's country in (CF-IPCountry), two letters. Read only from a
    // trusted peer. Unset: analytics by country and session locations stay empty.
    CLIENT_COUNTRY_HEADER: z
      .string()
      .regex(/^[A-Za-z0-9-]+$/, "A header name")
      .transform((name) => name.toLowerCase())
      .optional(),
    // Rate limits, shared by every API process through Redis.
    RATE_LIMIT_VIEWS_PER_MINUTE: z.coerce.number().int().min(1).default(30),
    // A player reports watch time every 15 seconds: 4 a minute per viewer, many viewers behind one address.
    RATE_LIMIT_WATCH_PER_MINUTE: z.coerce.number().int().min(1).default(240),
    // New images rendered on request (thumbnails at a time, animated GIF/WebP) per minute per client address.
    RATE_LIMIT_IMAGES_PER_MINUTE: z.coerce.number().int().min(1).default(30),
    RATE_LIMIT_MCP_PER_MINUTE: z.coerce.number().int().min(1).default(120),
    RATE_LIMIT_WORKER_TOKENS_PER_MINUTE: z.coerce.number().int().min(1).default(10),
    RATE_LIMIT_LIVE_AUTH_FAILURES_PER_MINUTE: z.coerce.number().int().min(1).default(10),
    RATE_LIMIT_UPLOAD_PARTS_PER_5_SECONDS: z.coerce.number().int().min(1).default(100),
    // A video stuck in dispatched/processing for this long is re-queued by the reaper.
    STALE_JOB_TIMEOUT_MINUTES: z.coerce.number().int().min(1).default(180),
    // Re-queues before a stuck video is marked failed.
    STALE_JOB_MAX_REQUEUES: z.coerce.number().int().min(0).default(2),
    // Attempts of a transcode job before the video fails, and the first retry's delay in seconds (each next
    // retry waits twice as long). Errors in the source itself are not retried.
    TRANSCODE_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(3),
    TRANSCODE_RETRY_BASE_SECONDS: z.coerce.number().int().min(0).max(3600).default(30),
    // A draft whose upload never finished is deleted after this many hours (default 7 days), with its open
    // multipart sessions. Direct uploads keep their own timeout.
    DRAFT_RETENTION_HOURS: z.coerce.number().int().min(1).default(168),
    // Days a ready video's original upload is kept, after which it is deleted (the HLS renditions stay).
    // Unset keeps every original for good. Organizations can set their own, and a video can be marked to keep it.
    SOURCE_RETENTION_DAYS: z.coerce.number().int().min(1).max(36_500).optional(),
    // Email addresses of the instance administrators, comma-separated, counted once verified: signed in, they
    // open /admin (`/v1/admin`: users, organizations, domains) and change any organization's media limits
    // (`/v1/admin/organizations/:orgId/limits`). Unset: nobody can.
    INSTANCE_ADMIN_EMAILS: z
      .string()
      .optional()
      .transform((value) =>
        (value ?? "")
          .split(",")
          .map((email) => email.trim().toLowerCase())
          .filter((email) => email !== ""),
      ),
    // Transcodes one organization may have active (dispatched or processing) at once. Workers still cap the total.
    MAX_TRANSCODES_PER_ORG: z.coerce.number().int().min(1).default(2),
    // Quotas (MKT-20), 0 for none: bytes one organization may store (measured hourly), and minutes of
    // video it may transcode per calendar month (UTC). Over the storage quota uploads are refused with
    // 413; over the encoding quota its queued videos wait for the next month.
    STORAGE_QUOTA_BYTES_PER_ORG: z.coerce.number().int().min(0).default(0),
    ENCODING_QUOTA_MINUTES_PER_ORG: z.coerce.number().int().min(0).default(0),
    // Hours one organization may stream live per calendar month (0: none): over it, no new session starts.
    LIVE_QUOTA_HOURS_PER_ORG: z.coerce.number().int().min(0).default(0),
    // Live streaming (off by default): with it off, /v1/live-streams answers 404.
    LIVE_ENABLED: z.stringbool().default(false),
    // Live streams one organization may have (idle or live).
    LIVE_MAX_STREAMS_PER_ORG: z.coerce.number().int().min(1).default(10),
    // Seconds a published stream may wait for a live worker to start it before its session ends with an error.
    LIVE_START_TIMEOUT_SECONDS: z.coerce.number().int().min(10).max(3600).default(120),
    // Longest a live session runs (seconds, default 12 h): then it ends, its recording is saved, and the
    // encoder's reconnect starts a new one. 0: no limit.
    LIVE_MAX_SESSION_SECONDS: z.coerce.number().int().min(0).max(604_800).default(43_200),
    // WebRTC (WHEP) viewers one live stream may have at once; more are told to play over HLS.
    LIVE_WEBRTC_MAX_VIEWERS: z.coerce.number().int().min(1).max(10_000).default(100),
    // Longest DVR window a live stream may ask for, in seconds (default 4 h). 0 turns DVR off for every stream.
    // The live worker keeps that much of each stream on disk: plan for its bitrate times this.
    LIVE_DVR_MAX_SECONDS: z.coerce
      .number()
      .int()
      .min(0)
      .max(24 * 3600)
      .default(4 * 3600),
    // Simulcast targets one live stream may have. An instance administrator can raise it per organization.
    LIVE_MAX_SIMULCAST_TARGETS: z.coerce.number().int().min(1).max(100).default(5),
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
    // Earlier SIMULCAST_ENCRYPTION_KEYs, comma-separated: stored keys they encrypted still decrypt, and are
    // encrypted again with the current key when read. Drop an old key once every target was read.
    SIMULCAST_PREVIOUS_ENCRYPTION_KEYS: z
      .string()
      .regex(/^[0-9a-fA-F]{64}(,[0-9a-fA-F]{64})*$/, "64 hex characters per key, comma-separated")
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
    // Largest file a multipart or direct upload may store (default 50 GiB, as the web app checks). Checked at init
    // against the size the client declares and at completion against the stored file, which is deleted when it is over.
    UPLOAD_MAX_BYTES: z.coerce.number().int().min(1).default(DEFAULT_MAX_UPLOAD_BYTES),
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
    // Embeddings for semantic search, any OpenAI-compatible `/embeddings` returning at most 1536 dimensions
    // (fewer are zero-padded). Changing the model re-indexes the library in the background.
    AI_EMBEDDINGS_BASE_URL: z.url().optional(),
    AI_EMBEDDINGS_API_KEY: z.string().min(1).optional(),
    AI_EMBEDDINGS_MODEL: z.string().min(1).optional(),
    // Languages every transcript's captions are translated into, comma-separated BCP 47 tags (`es,fr,de`).
    // Needs the LLM; config.ts checks each tag.
    AI_CAPTION_LANGUAGES: z.string().optional(),
    // Optional subsystems (all on by default). Off, their routes answer 404.
    // The MCP server for AI agents (/mcp).
    MCP_ENABLED: z.stringbool().default(true),
    // Upload from a URL (`input.url`): the API fetches files from addresses users choose.
    URL_INGEST_ENABLED: z.stringbool().default(true),
    // Webhook endpoints and deliveries. Off: /v1/webhooks answers 404 and no event is sent.
    WEBHOOKS_ENABLED: z.stringbool().default(true),
    // Log verbosity: trace, debug, info (default), warn, error, fatal or silent. Applies to the request log,
    // background work and Better Auth's own log (warnings and errors at the default).
    LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
    // `json` (default): one JSON object per line, for log shippers (Loki, Datadog, CloudWatch). `text`: readable lines.
    LOG_FORMAT: z.enum(["json", "text"]).default("json"),
    // Optional error reporting to a Sentry-compatible server (Sentry, GlitchTip): its DSN.
    // Every logged error with a stack is sent, at most once a minute per message. Unset: nothing is sent.
    ERROR_REPORTING_DSN: z.url().optional(),
    // `read-only` for upgrades, backups and incidents: changes through /api/v1 answer 503 and the dispatcher
    // pauses, while playback, browsing and sign-in keep working. `off` (default) for normal operation.
    MAINTENANCE_MODE: z.enum(["off", "read-only"]).default("off"),
    // Bearer token for GET /status (job queue counts and connected workers). Unset: /status answers 404.
    STATUS_TOKEN: z.string().min(16).optional(),
    // Set in the image at build time (the release tag and the commit); /health and /version report them.
    VIDCASTX_VERSION: z.string().min(1).default("dev"),
    VIDCASTX_REVISION: z.string().min(1).optional(),
    // Traces: the API exports OpenTelemetry spans only when an OTLP endpoint is set.
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
    OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: z.url().optional(),
    OTEL_SERVICE_NAME: z.string().min(1).default("vidcastx-api"),
    // What this process runs: `all`, or a comma-separated subset of http, webhooks, ingest, email, ai and cron.
    // Split HTTP replicas (API_ROLES=http) from one worker process (API_ROLES=webhooks,ingest,email,ai,cron).
    API_ROLES: z
      .string()
      .default("all")
      .refine((value) => parseApiRoles(value) !== null, {
        message: "all, or a comma-separated list of http, webhooks, ingest, email, ai and cron",
      }),
    // Run the AI worker in this API process (turn off on replicas that should only serve HTTP).
    AI_WORKER_ENABLED: z.stringbool().default(true),
    // AI runs one API process works on at once.
    AI_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(2),
    // Outputs the pipeline may produce, comma-separated: transcript, insights (chapters and summary), embeddings,
    // translation. Unset: all of them. config.ts checks each name.
    AI_FEATURES: z.string().optional(),
    // `all` (default): every ready video is processed. `none`: only on request (re-run, backfill).
    AI_AUTO_RUN: z.enum(["all", "none"]).default("all"),
    // Provider limits (defaults are the built-in values).
    AI_STT_TIMEOUT_SECONDS: z.coerce.number().int().min(10).max(86_400).optional(),
    // Speech is transcribed in pieces of at most this many seconds (default 600), then joined.
    AI_STT_CHUNK_SECONDS: z.coerce.number().int().min(60).max(7200).optional(),
    AI_LLM_TIMEOUT_SECONDS: z.coerce.number().int().min(10).max(86_400).optional(),
    AI_LLM_MAX_TOKENS: z.coerce.number().int().min(256).max(200_000).optional(),
    // Transcript tokens one chapters-and-summary prompt may carry; longer ones are summarised in parts.
    // Default by provider: Claude 150000, OpenAI-compatible 24000 (match your local model's context, e.g. Ollama num_ctx).
    AI_LLM_CONTEXT_TOKENS: z.coerce.number().int().min(2000).max(2_000_000).optional(),
    AI_TRANSLATION_BATCH_SIZE: z.coerce.number().int().min(1).max(500).optional(),
    AI_EMBEDDINGS_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(3600).optional(),
    // Unit prices (US dollars) for the AI cost estimate; unset counts that part as free (AI-18).
    AI_PRICE_STT_PER_MINUTE: z.coerce.number().min(0).max(1000).optional(),
    AI_PRICE_LLM_INPUT_PER_MILLION_TOKENS: z.coerce.number().min(0).max(10_000).optional(),
    AI_PRICE_LLM_OUTPUT_PER_MILLION_TOKENS: z.coerce.number().min(0).max(10_000).optional(),
    AI_PRICE_EMBEDDINGS_PER_MILLION_TOKENS: z.coerce.number().min(0).max(10_000).optional(),
    // Monthly AI limits per organization: past either, new AI runs are refused until the next month (UTC).
    AI_MONTHLY_MINUTES_LIMIT: z.coerce.number().int().min(0).max(10_000_000).optional(),
    AI_MONTHLY_COST_LIMIT_USD: z.coerce.number().min(0).max(10_000_000).optional(),
    // Webhook deliveries one API process sends at once.
    WEBHOOK_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(200).default(10),
    // Deliveries in flight to one endpoint at once, across every API process: a slow endpoint cannot hold
    // every worker slot and delay other organizations' events.
    WEBHOOK_ENDPOINT_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(3),
    // Webhook endpoints one organization may have.
    WEBHOOK_MAX_ENDPOINTS_PER_ORG: z.coerce.number().int().min(1).max(1000).default(20),
    // Turn an endpoint off after its deliveries have failed for good this many days in a row (0: never).
    // Owners and admins are emailed when an endpoint starts failing and when it is turned off.
    WEBHOOK_AUTO_DISABLE_DAYS: z.coerce.number().int().min(0).max(365).default(5),
    // Encrypts webhook signing secrets at rest: 32 random bytes as 64 hex characters (openssl rand -hex 32).
    // Unset: secrets are stored as they are. Set it once; stored secrets are encrypted in the background.
    DATA_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, "64 hex characters (openssl rand -hex 32)")
      .optional(),
    // Retention, in days (0 keeps rows forever). Settled webhook deliveries.
    RETENTION_WEBHOOK_DELIVERY_DAYS: z.coerce.number().int().min(0).default(30),
    // Sign-in sessions after they expired (they keep IP address and user agent).
    RETENTION_SESSION_DAYS: z.coerce.number().int().min(0).default(30),
    // Email verification and password reset tokens, and invitations, after they expired.
    RETENTION_VERIFICATION_DAYS: z.coerce.number().int().min(0).default(7),
    // Finished direct-upload records (completed, cancelled, timed out).
    RETENTION_UPLOAD_DAYS: z.coerce.number().int().min(0).default(30),
    // Ended live sessions of deleted or still existing streams.
    RETENTION_LIVE_SESSION_DAYS: z.coerce.number().int().min(0).default(365),
    // AI job rows of videos that no longer exist.
    RETENTION_AI_JOB_DAYS: z.coerce.number().int().min(0).default(30),
    // Audit log entries (who changed members, keys, settings, videos, webhooks and live streams).
    RETENTION_AUDIT_EVENT_DAYS: z.coerce.number().int().min(0).default(365),
    // Trashed videos are deleted for good after this many days (0: never, a legal hold).
    TRASH_RETENTION_DAYS: z.coerce.number().int().min(0).default(30),
    // Days a data export (organization, account or discovery) can be downloaded before it is deleted.
    // At most 7: the file links inside an export stop working after a week.
    EXPORT_RETENTION_DAYS: z.coerce.number().int().min(1).max(7).default(7),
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

  runtimeEnv: withFileSecrets(process.env),
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
