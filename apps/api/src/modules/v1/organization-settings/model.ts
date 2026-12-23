import { LANGUAGE_PATTERN } from "@server/captions/webvtt";
import { DOMAIN_PATTERN, MAX_EMBED_DOMAINS, MAX_IP_RULES } from "@server/modules/v1/viewer-access/rules";
import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";

import { MAX_PLAYBACK_TOKEN_TTL_SECONDS, MAX_SOURCE_RETENTION_DAYS, MAX_TRASH_RETENTION_DAYS } from "./service";

const _settingsSelect = createSelectSchema(organizationSettings);

const fields = {
  defaultVisibility: t.Union([t.Literal("private"), t.Literal("public")], {
    description:
      "Visibility of new videos and live streams created without one. `private` needs a signed playback token; `public` plays with the playback ID alone. Default `private`.",
  }),
  defaultFolderId: t.Nullable(
    t.String({
      pattern: "^fld_",
      description: "Folder new videos and live streams go to when created without one. `null`: none (the root).",
    }),
  ),
  aiEnabled: t.Boolean({
    description: "Off: no AI run starts for this organization's videos, automatically or on request.",
  }),
  aiCaptions: t.Boolean({
    description: "Transcript and captions. Every other AI stage reads the transcript, so off means no AI run.",
  }),
  aiChapters: t.Boolean({ description: "Chapters. Written by the same LLM call as the summary." }),
  aiSummary: t.Boolean({
    description: "Summary. With chapters and summary both off, the LLM stage is skipped.",
  }),
  aiTranslation: t.Boolean({ description: "Translate new captions into `captionLanguages` automatically." }),
  captionLanguages: t.Nullable(
    t.Array(t.String({ pattern: LANGUAGE_PATTERN }), {
      maxItems: 20,
      description:
        "BCP 47 tags (`es`, `pt-BR`) captions are translated into. `null`: the server's `AI_CAPTION_LANGUAGES`.",
    }),
  ),
  trashRetentionDays: t.Nullable(
    t.Integer({
      minimum: 1,
      maximum: MAX_TRASH_RETENTION_DAYS,
      description:
        "Days a trashed video is kept before it is deleted for good. `null`: the server's `TRASH_RETENTION_DAYS` (30 unless set; 0 there keeps trash for good).",
    }),
  ),
  sourceRetentionDays: t.Nullable(
    t.Integer({
      minimum: 0,
      maximum: MAX_SOURCE_RETENTION_DAYS,
      description:
        "Days a ready video's source file is kept before it is deleted; the HLS renditions stay. `0` keeps sources for good. `null`: the server's `SOURCE_RETENTION_DAYS` (unset keeps them). Videos with `keepSource` keep theirs. Retrying, adding downloads or clips need the source: after it is deleted, replace the video's file.",
    }),
  ),
  playbackTokenTtlSeconds: t.Nullable(
    t.Integer({
      minimum: 60,
      maximum: MAX_PLAYBACK_TOKEN_TTL_SECONDS,
      description:
        "Lifetime of a playback token minted without `ttlSeconds`, at most seven days. `null`: the server's default (one hour).",
    }),
  ),
  defaultMp4Support: t.Nullable(
    t.Union([t.Literal("none"), t.Literal("capped-1080p"), t.Literal("video-only"), t.Literal("audio-only")], {
      description:
        "Downloads of videos that set no `mp4Support`: `capped-1080p` (an MP4 of at most 1080p and the audio as M4A), `video-only` (the MP4 alone), `audio-only` (the M4A alone) or `none`. `null`: `none`.",
    }),
  ),
  maxResolution: t.Nullable(
    t.Union([t.Literal(720), t.Literal(1080), t.Literal(1440), t.Literal(2160)], {
      description:
        "Tallest rendition of new transcodes, never above the source. 1440 and 2160 cost far more encoding time and storage. `null`: the transcoder's `TRANSCODE_MAX_HEIGHT` (1080 unless set).",
    }),
  ),
  encodingPreset: t.Nullable(
    t.Union([t.Literal("economy"), t.Literal("standard"), t.Literal("high")], {
      description:
        "Quality of new transcodes: `economy` makes smaller files, `high` spends about 40% more bits on detail. `null`: `standard`, the transcoder's own settings.",
    }),
  ),
  hevcEnabled: t.Boolean({
    description:
      "Add HEVC renditions (fMP4) next to H.264 in new transcodes. HDR sources keep HDR in them. Skipped for encrypted videos, and when the transcoder's FFmpeg has no HEVC encoder.",
  }),
  av1Enabled: t.Boolean({
    description:
      "Add AV1 renditions next to H.264 in new transcodes, when the transcoder's FFmpeg has an AV1 encoder. Slow to encode. Skipped for encrypted videos.",
  }),
  hlsEncryption: t.Boolean({
    description:
      "Encrypt new transcodes with HLS AES-128. The key is served by the playback API under the video's rules: a `signed` video's key needs its token. Not DRM.",
  }),
  liveLatency: t.Union([t.Literal("standard"), t.Literal("low")], {
    description: "Latency of new live streams created without one.",
  }),
  liveDvrWindowSeconds: t.Integer({
    minimum: 0,
    description: "DVR window of new live streams, at most the server's `LIVE_DVR_MAX_SECONDS`. 0 turns DVR off.",
  }),
  liveRecordingEnabled: t.Boolean({ description: "Whether new live streams record each session as a video." }),
  liveReconnectWindowSeconds: t.Integer({
    minimum: 0,
    maximum: 1800,
    description: "Reconnect window of new live streams, in seconds.",
  }),
  liveRecordingVisibility: t.Union([t.Literal("private"), t.Literal("public"), t.Null()], {
    description: "Visibility of the video a session's recording becomes. `null`: the stream's own.",
  }),
  liveCaptionsEnabled: t.Boolean({
    description:
      "Whether new live streams created without `liveCaptions` get them. Refused (400) without a speech-to-text provider; a stream created with `latency: low` gets none. Default off.",
  }),
  requireReview: t.Boolean({
    description:
      "On: a member's video becomes public (directly or by schedule) only after an owner or admin approved it. Owners, admins and API keys publish without review. Default off.",
  }),
  requireTwoFactor: t.Boolean({
    description:
      "Members must turn on two-factor authentication before they can use the organization from a browser; until then every request answers 403. API keys are not affected. The person turning it on must have it on already.",
  }),
  watchPageEnabled: t.Boolean({
    description:
      "Whether videos get a public watch page (`/v/:playbackId`) and an oEmbed answer. Off: both answer 404 unless a video turns them on.",
  }),
  embedEnabled: t.Boolean({
    description: "Whether videos get an embed (`/embed/:playbackId`). Off: it answers 404 unless a video turns it on.",
  }),
  showViewCount: t.Boolean({
    description: "Whether the public watch page shows each video's view count. Default on.",
  }),
  embedDomains: t.Nullable(
    t.Array(t.String({ pattern: DOMAIN_PATTERN, maxLength: 253 }), {
      maxItems: MAX_EMBED_DOMAINS,
      description:
        "Host names that may embed and play the organization's videos and live streams (`example.com`, or `*.example.com` for its subdomains). `null` or empty: any site. A video can set its own list.",
    }),
  ),
  ipAllowList: t.Nullable(
    t.Array(t.String({ minLength: 2, maxLength: 64 }), {
      maxItems: MAX_IP_RULES,
      description: "Addresses and CIDR ranges that may play. `null` or empty: any address. A video can set its own.",
    }),
  ),
  ipDenyList: t.Nullable(
    t.Array(t.String({ minLength: 2, maxLength: 64 }), {
      maxItems: MAX_IP_RULES,
      description: "Addresses and CIDR ranges that may not play. Wins over the allow list.",
    }),
  ),
  brandName: t.Nullable(
    t.String({
      minLength: 1,
      maxLength: 100,
      description: "Name shown on the watch page, in page titles and as the oEmbed provider instead of the product's.",
    }),
  ),
  brandAccentColor: t.Nullable(
    t.String({ pattern: "^#[0-9A-Fa-f]{6}$", description: "Accent colour of the watch page, as `#rrggbb`." }),
  ),
  brandLogoUrl: t.Nullable(
    t.String({
      pattern: String.raw`^https://[^\s]+$`,
      maxLength: 2048,
      description: "HTTPS URL of a logo for the watch page.",
    }),
  ),
  brandPlayerColor: t.Nullable(
    t.String({
      pattern: "^#[0-9A-Fa-f]{6}$",
      description: "Colour of the player's controls on the watch page and embed. `null`: the accent colour.",
    }),
  ),
};

/** What `PATCH /v1/organization/settings` takes: any subset of the settings. */
export const UpdateOrganizationSettingsBody = t.Partial(t.Object(fields));

/** Public shape: allowlist of the stored settings, plus the server's defaults the `null` ones fall back to. */
export const OrganizationSettingsResponse = t.Composite([
  t.Pick(_settingsSelect, [
    "defaultVisibility",
    "defaultFolderId",
    "aiEnabled",
    "aiCaptions",
    "aiChapters",
    "aiSummary",
    "aiTranslation",
    "trashRetentionDays",
    "sourceRetentionDays",
    "playbackTokenTtlSeconds",
    "defaultMp4Support",
    "hevcEnabled",
    "av1Enabled",
    "hlsEncryption",
    "liveLatency",
    "liveDvrWindowSeconds",
    "liveRecordingEnabled",
    "liveReconnectWindowSeconds",
    "liveRecordingVisibility",
    "liveCaptionsEnabled",
    "requireReview",
    "requireTwoFactor",
    "watchPageEnabled",
    "embedEnabled",
    "showViewCount",
    "brandName",
    "brandAccentColor",
    "brandLogoUrl",
    "brandPlayerColor",
    "updatedAt",
  ]),
  t.Object({
    captionLanguages: t.Nullable(t.Array(t.String())),
    maxResolution: t.Nullable(t.Integer({ description: "720, 1080, 1440 or 2160; `null`: the transcoder's own." })),
    encodingPreset: t.Nullable(
      t.Union([t.Literal("economy"), t.Literal("standard"), t.Literal("high")], { description: "`null`: `standard`." }),
    ),
    embedDomains: t.Nullable(t.Array(t.String())),
    ipAllowList: t.Nullable(t.Array(t.String())),
    ipDenyList: t.Nullable(t.Array(t.String())),
    instanceDefaults: t.Object(
      {
        captionLanguages: t.Array(t.String()),
        trashRetentionDays: t.Integer(),
        sourceRetentionDays: t.Integer({
          description: "`SOURCE_RETENTION_DAYS`; 0 when unset (sources kept for good).",
        }),
        playbackTokenTtlSeconds: t.Integer(),
        liveDvrMaxSeconds: t.Integer(),
      },
      { description: "The server's defaults and limits, which the `null` settings fall back to." },
    ),
  }),
]);

export const ErrorResponse = t.Object({ error: t.String() });
