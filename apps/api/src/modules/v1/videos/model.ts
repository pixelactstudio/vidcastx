import { MAX_CHAPTERS } from "@server/ai/edit";
import { MAX_CUE_TEXT, MAX_CUES } from "@server/captions/cues";
import { LANGUAGE_PATTERN, MAX_CAPTIONS_BYTES } from "@server/captions/webvtt";
import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { CAPTION_KINDS, CAPTION_SOURCES } from "@vidcastx/database/schema/caption-schema";
import {
  AUDIO_TRACK_ROLES,
  AUDIO_TRACK_SOURCES,
  AUDIO_TRACK_STATUSES,
  STATIC_RENDITION_NAMES,
  STATIC_RENDITION_STATUSES,
} from "@vidcastx/database/schema/media-schema";
import { shareLinks, videoPlaybackIds } from "@vidcastx/database/schema/playback-schema";
import {
  AUDIO_DESCRIPTION_STATES,
  ENCODING_PRESETS,
  MP4_SUPPORT_VALUES,
  PLAYBACK_POLICIES,
  REVIEW_STATUSES,
  videos,
  videoStatusEnum,
} from "@vidcastx/database/schema/video-schema";
import { EXTRA_CODECS } from "@vidcastx/queue/types";

import { CAPTION_STATUSES } from "./accessibility";
import { FAILURE_CODES } from "./failure-reasons";
import { MAX_METADATA_KEYS, MAX_METADATA_VALUE_LENGTH, MAX_TAG_LENGTH, MAX_TAGS, METADATA_KEY_PATTERN } from "./labels";

/**
 * Schemas derived from Drizzle table using drizzle-typebox
 * These are the source of truth for validation and OpenAPI docs
 */

const _videoSelect = createSelectSchema(videos);

export const Tags = t.Array(t.String({ minLength: 1, maxLength: MAX_TAG_LENGTH }), {
  maxItems: MAX_TAGS,
  description: `Labels for organizing and filtering, at most ${String(MAX_TAGS)} of ${String(MAX_TAG_LENGTH)} characters each. Stored lowercase, each once; no commas.`,
});

export const Metadata = t.Record(
  t.String({ pattern: METADATA_KEY_PATTERN }),
  t.String({ maxLength: MAX_METADATA_VALUE_LENGTH }),
  {
    maxProperties: MAX_METADATA_KEYS,
    description: `Your own key-value data, at most ${String(MAX_METADATA_KEYS)} keys (letters, digits, \`_\`, \`.\`, \`-\`, up to 64 characters) with string values of up to ${String(MAX_METADATA_VALUE_LENGTH)} characters. Filter the list with \`metadata[key]=value\`. Sending it replaces the whole object.`,
  },
);

// Not t.UnionEnum: it defaults to its first value, so every update would state the audio description.
export const AudioDescription = t.Union(
  [t.Literal(AUDIO_DESCRIPTION_STATES[0]), t.Literal(AUDIO_DESCRIPTION_STATES[1])],
  {
    description:
      "Audio description (WCAG 1.2.5): `included` when the video is described, `not_needed` when nothing visual needs describing. Null: not stated.",
  },
);

const AccessibilitySchema = t.Object(
  {
    captions: t.UnionEnum(CAPTION_STATUSES, {
      description:
        "`none` (no caption track), `auto` (only tracks no person has checked) or `reviewed` (a person uploaded, edited or approved a track)",
    }),
    transcript: t.Boolean({ description: "A finished transcript exists" }),
    audioDescription: t.Nullable(AudioDescription),
    complete: t.Boolean({
      description: "Reviewed captions and a stated audio description: what WCAG 2.2 AA asks of prerecorded video",
    }),
  },
  { description: "How accessible the video is, computed from its captions, transcript and audio description" },
);

/** A new schema each time: Elysia changes the response schemas it compiles, so routes must not share a union. */
export function failureCodeSchema() {
  return t.Nullable(
    t.UnionEnum(FAILURE_CODES, { description: "Why a `failed` video failed, as a stable name; null otherwise" }),
  );
}

// Public video shape — an explicit allowlist (fail closed). Internal columns
// (orgId, uploaderId, errorReason, masterAccessUrl, takenDownBy) never leave the API.
export const VideoResponse = t.Composite([
  t.Pick(_videoSelect, [
    "id",
    "title",
    "description",
    "externalId",
    "passthrough",
    "folderId",
    "visibility",
    "pinned",
    "status",
    "playbackId",
    "playbackPolicy",
    "duration",
    "resolution",
    "aspectRatio",
    "views",
    "scheduledAt",
    "publishedAt",
    "createdAt",
    "updatedAt",
    "deletedAt",
    "keepSource",
    "sourceDeletedAt",
  ]),
  t.Object({
    tags: t.Array(t.String()),
    metadata: t.Record(t.String(), t.String(), { description: "Your own key-value data" }),
    audioDescription: t.Nullable(AudioDescription),
    accessibility: AccessibilitySchema,
    reviewStatus: t.Nullable(
      t.UnionEnum(REVIEW_STATUSES, {
        description: "Review before publishing: `pending`, `approved` or `changes_requested`; null when never reviewed",
      }),
    ),
    takenDownAt: t.Nullable(
      t.Date({ description: "Set while an owner or admin has taken the video down; it does not play" }),
    ),
    takedownReason: t.Nullable(t.String({ description: "Why it was taken down (the team's note)" })),
    aiEnabled: t.Nullable(
      t.Boolean({
        description:
          "Whether AI (transcript, captions, chapters, summary, search) may process the video. Null follows the organization's default.",
      }),
    ),
    aiLanguage: t.Nullable(
      t.String({ description: "Spoken language given for speech-to-text (BCP 47); null lets the model detect it" }),
    ),
    failureReason: t.Nullable(t.String()),
    failureCode: failureCodeSchema(),
    thumbnailUrl: t.Nullable(t.String()),
    previewUrl: t.Nullable(t.String()),
    // API playback proxy URL (master.m3u8); signed videos need `?token=`.
    playbackUrl: t.Nullable(t.String()),
    hasVideo: t.Boolean({ description: "False for an audio-only video (an audio file was uploaded)" }),
    mp4Support: t.Nullable(
      t.UnionEnum(MP4_SUPPORT_VALUES, {
        description: "Downloads of this video; null follows the organization's default",
      }),
    ),
    maxResolution: t.Nullable(
      t.Integer({ description: "Tallest rendition in pixels; null follows the organization's default" }),
    ),
    encodingPreset: t.Nullable(
      t.UnionEnum(ENCODING_PRESETS, {
        description: "Quality tier (`economy`, `standard`, `high`); null follows the organization's default",
      }),
    ),
    source: t.Nullable(
      t.Object(
        {
          codec: t.Nullable(t.String({ description: "As FFmpeg names it, e.g. `h264`, `hevc`, `prores`" })),
          width: t.Integer({ description: "0 for an audio-only file" }),
          height: t.Integer({ description: "0 for an audio-only file" }),
          fps: t.Number(),
          bytes: t.Number(),
        },
        { description: "The uploaded file, once a transcoder read it" },
      ),
    ),
    renditions: t.Array(t.String(), {
      description: "The H.264 renditions of the last transcode, tallest first, e.g. `1080p`, `720p60`",
    }),
    codecs: t.Array(t.UnionEnum(EXTRA_CODECS), {
      description: "Codec ladders the master playlist carries beside H.264 (`hevc`, `av1`)",
    }),
    encrypted: t.Boolean({ description: "Whether the HLS segments are AES-128 encrypted" }),
    posterTime: t.Nullable(t.Number({ description: "Seconds into the video the poster is taken at; null: automatic" })),
    customPoster: t.Boolean({ description: "The poster is an uploaded image, which transcodes keep" }),
    clipOf: t.Nullable(t.String({ description: "The video this one is a clip of; null when it is not a clip" })),
    clipStart: t.Nullable(t.Number()),
    clipEnd: t.Nullable(t.Number()),
  }),
]);

/**
 * A choice of `mp4Support`, as requests send it. Literals, not t.UnionEnum: Elysia fills an enum's
 * first value in as a default, so every update leaving it out would turn downloads off.
 */
export const Mp4SupportInput = t.Union(
  [t.Literal("none"), t.Literal("capped-1080p"), t.Literal("video-only"), t.Literal("audio-only")],
  {
    description:
      "`capped-1080p`: an MP4 of at most 1080p and the audio as M4A; `video-only`: the MP4 only; `audio-only`: the M4A only; `none`: no downloads",
  },
);

/** A choice of `maxResolution`, as requests send it. */
export const MaxResolutionInput = t.Union([t.Literal(720), t.Literal(1080), t.Literal(1440), t.Literal(2160)], {
  description: "Tallest rendition: 720, 1080, 1440 or 2160. A video is never upscaled.",
});

/** A choice of `encodingPreset`, as requests send it. */
export const EncodingPresetInput = t.Union([t.Literal("economy"), t.Literal("standard"), t.Literal("high")], {
  description:
    "Quality tier: `economy` makes smaller files, `standard` follows the transcoder's settings, `high` spends about 40% more bits on detail. Applies the next time the video is transcoded or replaced.",
});

export const ExternalId = t.String({
  minLength: 1,
  maxLength: 128,
  description: "Your own ID for this video, such as a record ID in your app. Not unique.",
});
export const Passthrough = t.String({
  maxLength: 1000,
  description: "Up to 1,000 characters of your own data, stored and returned untouched.",
});
export const AiEnabled = t.Boolean({
  description:
    "`false` keeps the video away from AI: its audio and text are never sent to a speech-to-text or language model provider. Omit (or null) to follow the organization's default.",
});
export const AiLanguage = t.String({
  pattern: LANGUAGE_PATTERN,
  description:
    "The spoken language (BCP 47, e.g. `en`), passed to speech-to-text instead of letting it guess. Omit (or null) to detect it.",
});

// Create draft video — filename, contentType and input are API-only, not stored in DB.
/**
 * The type a source upload may declare: any `video/*` or `audio/*` (an
 * audio file becomes an audio-only video), or the generic types browsers
 * give MXF and other broadcast containers. The file's extension is
 * what decides whether it is accepted (`@vidcastx/media-formats`); no other
 * type (HTML, scripts) can ever be stored as a source.
 */
const SourceContentType = t.String({
  pattern: "^((video|audio)/[A-Za-z0-9.+-]+|application/(mxf|octet-stream|ogg))$",
  maxLength: 255,
});

// Either `filename` (then upload with the multipart routes) or `input.url` (the API fetches it).
export const CreateVideoBody = t.Object({
  filename: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 255,
      description: "Name of the file you will upload; omit it when you send `input`",
    }),
  ),
  contentType: t.Optional(SourceContentType),
  input: t.Optional(
    t.Union([
      t.Object(
        {
          url: t.String({
            minLength: 1,
            maxLength: 2048,
            description: "Public http(s) URL of the video file",
          }),
        },
        { description: "Fetch the file from a URL instead of uploading it; omit `filename` and `contentType`" },
      ),
      t.Object(
        {
          videoId: t.String({ pattern: "^vid_", description: "The ready video to clip" }),
          start: t.Number({ minimum: 0, description: "Seconds into that video the clip starts at" }),
          end: t.Number({ exclusiveMinimum: 0, description: "Seconds into that video the clip ends at" }),
        },
        {
          description:
            "Make a clip of another video of the organization, cut server-side from its kept source; omit `filename` and `contentType`",
        },
      ),
    ]),
  ),
  title: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
  description: t.Optional(t.String({ maxLength: 5000 })),
  folderId: t.Optional(t.Nullable(t.String({ pattern: "^fld_" }))),
  visibility: t.Optional(t.Union([t.Literal("private"), t.Literal("public")])),
  externalId: t.Optional(t.Nullable(ExternalId)),
  passthrough: t.Optional(t.Nullable(Passthrough)),
  aiEnabled: t.Optional(t.Nullable(AiEnabled)),
  aiLanguage: t.Optional(t.Nullable(AiLanguage)),
  tags: t.Optional(Tags),
  metadata: t.Optional(Metadata),
});

// Update video metadata: at least one field, with the same limits as on create.
export const UpdateVideoBody = t.Composite(
  [
    t.Partial(t.Pick(_videoSelect, ["visibility", "folderId", "pinned"])),
    t.Object({
      scheduledAt: t.Optional(
        t.Nullable(
          t.Date({
            description:
              "When to make the private video public (ISO 8601, in the future); null cancels the schedule. Needs an approved review from a member when the organization requires review.",
          }),
        ),
      ),
      title: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
      description: t.Optional(t.Nullable(t.String({ maxLength: 5000 }))),
      externalId: t.Optional(t.Nullable(ExternalId)),
      passthrough: t.Optional(t.Nullable(Passthrough)),
      aiEnabled: t.Optional(t.Nullable(AiEnabled)),
      aiLanguage: t.Optional(t.Nullable(AiLanguage)),
      keepSource: t.Optional(
        t.Boolean({
          description:
            "Keep the source file whatever the organization's source retention. Once the policy deleted it, `sourceDeletedAt` is set and re-transcoding needs a new file.",
        }),
      ),
      mp4Support: t.Optional(t.Nullable(Mp4SupportInput)),
      maxResolution: t.Optional(t.Nullable(MaxResolutionInput)),
      encodingPreset: t.Optional(t.Nullable(EncodingPresetInput)),
      posterTime: t.Optional(
        t.Nullable(
          t.Number({
            minimum: 0,
            description:
              "Seconds into the video to take the poster at; it applies the next time the video is transcoded or replaced. Null: automatic.",
          }),
        ),
      ),
      tags: t.Optional(Tags),
      metadata: t.Optional(Metadata),
      audioDescription: t.Optional(t.Nullable(AudioDescription)),
    }),
  ],
  { minProperties: 1, description: "Send at least one field; only those change." },
);

// List query: filters, page or cursor paging, plus `trashed=true` to list the trash instead
export const ListVideosQuery = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, default: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 10 })),
  cursor: t.Optional(
    t.String({ minLength: 1, description: "`nextCursor` from the previous page. Takes precedence over `page`." }),
  ),
  trashed: t.Optional(t.BooleanString()),
  // Not t.UnionEnum: it defaults to its first value, which would filter every list to drafts.
  status: t.Optional(t.Union(videoStatusEnum.enumValues.map((value) => t.Literal(value)))),
  folderId: t.Optional(t.String({ pattern: "^fld_" })),
  externalId: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
  q: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 200,
      description: "Only videos whose title, external ID or a tag contains this text, or whose ID is exactly it.",
    }),
  ),
  title: t.Optional(
    t.String({ minLength: 1, maxLength: 200, description: "Only videos whose title contains this text." }),
  ),
  type: t.Optional(
    t.Union([t.Literal("on-demand"), t.Literal("live")], {
      description: "`live`: recordings of live streams; `on-demand`: uploads, imports and clips.",
    }),
  ),
  createdAfter: t.Optional(
    t.String({ format: "date-time", description: "Only videos created strictly after this time (ISO 8601)." }),
  ),
  createdBefore: t.Optional(
    t.String({ format: "date-time", description: "Only videos created strictly before this time (ISO 8601)." }),
  ),
  tag: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 1000,
      description: "Comma-separated tags; only videos carrying every one of them.",
    }),
  ),
  captions: t.Optional(
    t.Union(
      CAPTION_STATUSES.map((value) => t.Literal(value)),
      { description: "Only videos whose captions are `none`, `auto` or `reviewed`." },
    ),
  ),
  accessibility: t.Optional(
    t.Union([t.Literal("complete"), t.Literal("incomplete")], {
      description:
        "Only videos whose accessibility is `complete` (reviewed captions and a stated audio description) or not.",
    }),
  ),
  audioDescription: t.Optional(
    t.Union([t.Literal("not_stated"), t.Literal("not_needed"), t.Literal("included")], {
      description: "Only videos whose audio description is `included`, `not_needed`, or was never stated.",
    }),
  ),
  review: t.Optional(
    t.Union(
      REVIEW_STATUSES.map((value) => t.Literal(value)),
      { description: "Only videos in this review status." },
    ),
  ),
  scheduled: t.Optional(t.BooleanString({ description: "`true`: only videos scheduled to be published." })),
  takenDown: t.Optional(t.BooleanString({ description: "`true`: only taken-down videos; `false`: none of them." })),
});

// Mint a playback token; TTL defaults to the organization's setting (one hour unless changed), at most seven days
const TokenTtl = t.Integer({
  minimum: 60,
  maximum: 365 * 24 * 60 * 60,
  description:
    "Lifetime in seconds. Defaults to the organization's `playbackTokenTtlSeconds` (else `PLAYBACK_TOKEN_DEFAULT_TTL_SECONDS`, 1 hour); longer than `PLAYBACK_TOKEN_MAX_TTL_SECONDS` (7 days by default) answers 400.",
});

const TokenPlaybackId = t.String({
  minLength: 1,
  maxLength: 64,
  description:
    "Which of the video's playback IDs the token plays: its own (the default) or one of its extra IDs (`/playback-ids`).",
});

export const PlaybackTokenBody = t.Optional(
  t.Object({
    ttlSeconds: t.Optional(TokenTtl),
    playbackId: t.Optional(TokenPlaybackId),
  }),
);

/** The identifier of a viewer in the customer's own system (MKT-27). */
export const VIEWER_ID_PATTERN = "^[A-Za-z0-9_.:@-]{1,128}$";
const ViewerId = t.String({
  pattern: VIEWER_ID_PATTERN,
  description:
    "Your own identifier of the viewer (a user ID, at most 128 letters, digits and `_.:@-`). Signs this viewer into the token: the player records their progress, and resumes where they stopped. Works for public videos too.",
});

export const VideoPlaybackTokenBody = t.Optional(
  t.Object({
    ttlSeconds: t.Optional(TokenTtl),
    playbackId: t.Optional(TokenPlaybackId),
    viewerId: t.Optional(ViewerId),
  }),
);

export const PlaybackTokenResponse = t.Object({
  token: t.String(),
  expiresAt: t.String({ format: "date-time" }),
});

// Video ID param
export const VideoIdParam = t.Object({
  id: t.String({ pattern: "^vid_" }),
});

// Multipart upload init
export const MultipartInitBody = t.Object({
  contentType: SourceContentType,
  size: t.Optional(
    t.Integer({
      minimum: 1,
      description:
        "The file's size in bytes. Optional; when sent, a file over the server's upload limit is refused at once (413) instead of after the upload.",
    }),
  ),
});

// Multipart sign part
export const MultipartSignQuery = t.Object({
  uploadId: t.String(),
  partNumber: t.Numeric({ minimum: 1, maximum: 10_000, description: "1 to 10,000, the most S3 allows" }),
});

// Multipart complete
export const MultipartCompleteBody = t.Object({
  uploadId: t.String(),
  parts: t.Array(
    t.Object({
      ETag: t.String(),
      PartNumber: t.Numeric(),
    }),
  ),
});

// Multipart list parts
export const MultipartListPartsQuery = t.Object({
  uploadId: t.String(),
});

// Multipart abort
export const MultipartAbortBody = t.Object({
  uploadId: t.String(),
});

/** How a running transcode stands. */
const TranscodeFields = t.Object({
  // Percent of the running transcode (0 to 100) while `processing`; null otherwise.
  progress: t.Nullable(t.Integer({ minimum: 0, maximum: 100 })),
  transcode: t.Nullable(
    t.Object(
      {
        renditions: t.Array(t.Object({ name: t.String(), progress: t.Integer({ minimum: 0, maximum: 100 }) }), {
          description: "The H.264 renditions being made, each with its own percentage",
        }),
        etaSeconds: t.Nullable(t.Integer({ description: "Seconds left at the pace so far; null while unknown" })),
        worker: t.Nullable(t.String({ description: "The transcoder's host name" })),
        ffmpegVersion: t.Nullable(t.String()),
        startedAt: t.Nullable(t.String({ format: "date-time" })),
      },
      { description: "The running transcode while `processing`; null otherwise" },
    ),
  ),
});

/** A video as lists return it, with how far its transcode is. */
const ListedVideoResponse = t.Composite([
  VideoResponse,
  TranscodeFields,
  t.Object({
    canEdit: t.Boolean({
      description:
        "Whether you may change this video: owners, admins and API keys any, a member the ones they uploaded, a viewer none",
    }),
    deletesAt: t.Nullable(
      t.Date({
        description:
          "When the trash deletes the video for good. Null outside the trash, under a legal hold, and when the trash keeps videos forever.",
      }),
    ),
  }),
]);

// List response
export const VideoListResponse = t.Object({
  page: t.Numeric(),
  limit: t.Numeric(),
  total: t.Numeric(),
  storedBytes: t.Numeric({
    description: "Bytes every matching video keeps in object storage, as measured once an hour.",
  }),
  nextCursor: t.Nullable(t.String({ description: "Pass as `cursor` for the next page; null on the last page." })),
  videos: t.Array(ListedVideoResponse),
});

export const VideoTagsResponse = t.Object({
  tags: t.Array(t.Object({ tag: t.String(), count: t.Integer({ minimum: 1 }) })),
});

// Create response
export const CreateVideoResponse = t.Object({
  status: t.Literal("created"),
  data: VideoResponse,
});

// Error response
export const ErrorResponse = t.Object({
  error: t.String(),
});

// Generic success response
export const SuccessResponse = t.Object({
  status: t.String(),
  videoId: t.String(),
});

// Multipart init response
// The object's storage key stays on the server: every later step finds it from the video.
export const MultipartInitResponse = t.Object({
  uploadId: t.String(),
});

// Multipart sign-part response
export const MultipartSignResponse = t.Object({
  url: t.String(),
  headers: t.Object(
    { "Content-Type": t.String() },
    { description: "Send these headers with the PUT; the URL is only valid with them." },
  ),
});

// Multipart list-parts response
export const MultipartPartsResponse = t.Array(
  t.Object({
    PartNumber: t.Optional(t.Number()),
    ETag: t.Optional(t.String()),
    Size: t.Optional(t.Number()),
  }),
);

const AiStageStatus = t.Union([
  t.Literal("pending"),
  t.Literal("processing"),
  t.Literal("completed"),
  t.Literal("failed"),
]);

const AiStageName = t.Union([
  t.Literal("transcribe"),
  t.Literal("generate_metadata"),
  t.Literal("generate_tags"),
  t.Literal("extract"),
  t.Literal("embed"),
  t.Literal("translate"),
]);

const TranscriptSegmentSchema = t.Object({
  start: t.Number({ description: "Seconds from the start" }),
  end: t.Number({ description: "Seconds from the start" }),
  text: t.String(),
});

// AI outputs for the studio. Error logs and storage keys never leave the API.
export const InsightsResponse = t.Object({
  status: t.Union(
    [
      t.Literal("disabled"),
      t.Literal("none"),
      t.Literal("pending"),
      t.Literal("processing"),
      t.Literal("completed"),
      t.Literal("failed"),
    ],
    { description: "`disabled` when no AI provider is configured; `none` when no run has been planned yet" },
  ),
  stages: t.Array(
    t.Object({
      stage: AiStageName,
      status: AiStageStatus,
      tokensUsed: t.Nullable(t.Number()),
      audioSeconds: t.Nullable(t.Number({ description: "Seconds of audio sent to speech-to-text (`transcribe`)" })),
      estimatedCostUsd: t.Nullable(
        t.Number({ description: "Estimated cost in US dollars from the server's unit prices; 0 when none are set" }),
      ),
      // The target language of a `translate` stage; null for the others.
      language: t.Nullable(t.String()),
    }),
  ),
  transcript: t.Nullable(
    t.Object({
      source: t.Union([t.Literal("speech"), t.Literal("captions")], {
        description: "`speech`: speech-to-text wrote it; `captions`: it is read from the uploaded captions",
      }),
      language: t.String(),
      confidence: t.Nullable(
        t.Integer({ description: "0 to 100: how sure speech-to-text was; null when the model does not say" }),
      ),
    }),
  ),
  summary: t.Nullable(
    t.Object({
      short: t.String(),
      text: t.String(),
      keyPoints: t.Array(t.String()),
      topics: t.Array(t.String()),
    }),
  ),
  chapters: t.Array(t.Object({ start: t.Number(), end: t.Nullable(t.Number()), title: t.String() })),
  aiTags: t.Array(t.String(), {
    description:
      "Keywords the AI chose for the video, most relevant first, when the organization turned AI tags on. Separate from tags people set.",
  }),
  extraction: t.Nullable(
    t.Record(t.String(), t.Unknown(), {
      description:
        "The result of the organization's structured extraction, shaped by its schema (Settings → AI); null until it ran.",
    }),
  ),
  captions: t.Array(
    t.Object({ language: t.String(), label: t.String(), url: t.String({ description: "Presigned WebVTT URL" }) }),
  ),
});

export const TranscriptResponse = t.Object({
  language: t.String(),
  text: t.String(),
  segments: t.Array(TranscriptSegmentSchema),
});

export const StoryboardBackfillResponse = t.Object({
  status: t.Literal("queued"),
});

export const AiRerunBody = t.Optional(
  t.Object({
    stages: t.Optional(
      t.Array(AiStageName, {
        minItems: 1,
        uniqueItems: true,
        description:
          "Only these stages; the others keep their outputs. `generate_metadata`, `generate_tags`, `extract`, `embed` and `translate` reuse the current transcript. Default: every stage. `generate_tags` and `extract` run only when the organization turned them on.",
      }),
    ),
    language: t.Optional(
      t.Nullable(
        t.String({
          pattern: LANGUAGE_PATTERN,
          description:
            "Transcribe as this spoken language (BCP 47) instead of detecting it; saved on the video for later runs. Null goes back to detection.",
        }),
      ),
    ),
  }),
);

/** One download of a video (MKT-07). */
export const StaticRenditionResponse = t.Object({
  name: t.UnionEnum(STATIC_RENDITION_NAMES, { description: "`highest.mp4` (at most 1080p) or `audio.m4a`" }),
  status: t.UnionEnum(STATIC_RENDITION_STATUSES, {
    description: "`preparing`, `ready`, `skipped` (the source has no picture, or no sound) or `failed`",
  }),
  byteSize: t.Nullable(t.Number()),
  width: t.Nullable(t.Number()),
  height: t.Nullable(t.Number()),
  url: t.Nullable(t.String({ description: "Redirects to the file once ready; a signed video's needs `?token=`" })),
});

/** One audio track a viewer can pick (TX-30, MKT-09). */
export const AudioTrackResponse = t.Object({
  id: t.String(),
  name: t.String({ description: "What the player's audio menu shows" }),
  language: t.Nullable(t.String({ description: "BCP 47 language tag" })),
  role: t.UnionEnum(AUDIO_TRACK_ROLES, {
    description: "`main`, `alternate`, `description` (audio description), `dub` or `commentary`",
  }),
  source: t.UnionEnum(AUDIO_TRACK_SOURCES, { description: "`source`: in the uploaded file; `upload`: added later" }),
  status: t.UnionEnum(AUDIO_TRACK_STATUSES, {
    description: "An uploaded track is `waiting` for its file, `preparing`, then `ready` or `failed`",
  }),
  channels: t.Integer(),
  isDefault: t.Boolean(),
  createdAt: t.Date(),
});

/** One video as `GET /v1/videos/:id` returns it: the video, how far its transcode is, its downloads and replacement. */
export const VideoDetailResponse = t.Composite([
  ListedVideoResponse,
  t.Object({
    uploadedBy: t.Nullable(
      t.String({ description: "Name of the person who uploaded it; null for an API key or a deleted account" }),
    ),
    takenDownBy: t.Nullable(t.String({ description: "Name of the person who took it down" })),
    notifyWhenReady: t.Boolean({ description: "You asked for an email once this video is ready" }),
    staticRenditions: t.Array(StaticRenditionResponse),
    replacement: t.Nullable(
      t.Object(
        {
          id: t.String(),
          status: t.UnionEnum(videoStatusEnum.enumValues),
          filename: t.Nullable(
            t.String({ description: "Name of the new file; null for a replacement started before names were kept" }),
          ),
          failureReason: t.Nullable(t.String()),
        },
        { description: "A new file on its way (MKT-44); the video keeps playing its current file until it is ready" },
      ),
    ),
  }),
]);

export const AudioTrackParams = t.Object({
  id: t.String({ pattern: "^vid_" }),
  trackId: t.String({ pattern: "^atr_" }),
});

export const AudioTrackListResponse = t.Object({ audioTracks: t.Array(AudioTrackResponse) });

const AudioTrackLanguage = t.String({ pattern: LANGUAGE_PATTERN, description: "BCP 47 language tag, e.g. `es`" });
const UploadedTrackRole = t.Union(
  [t.Literal("alternate"), t.Literal("description"), t.Literal("dub"), t.Literal("commentary")],
  { description: "`alternate` (default), `description` (audio description), `dub` or `commentary`" },
);

export const CreateAudioTrackBody = t.Object({
  filename: t.String({ minLength: 1, maxLength: 255 }),
  contentType: SourceContentType,
  size: t.Optional(
    t.Integer({ minimum: 1, description: "The file's size in bytes; over the limit is refused at once" }),
  ),
  name: t.Optional(t.String({ minLength: 1, maxLength: 200, description: "What the audio menu shows" })),
  language: t.Optional(t.Nullable(AudioTrackLanguage)),
  role: t.Optional(UploadedTrackRole),
});

export const CreateAudioTrackResponse = t.Object({
  audioTrack: AudioTrackResponse,
  upload: t.Object({
    url: t.String({ description: "PUT the file here, with `headers`; then call `complete`" }),
    headers: t.Object({ "Content-Type": t.String() }),
  }),
});

export const UpdateAudioTrackBody = t.Object(
  {
    name: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
    language: t.Optional(t.Nullable(AudioTrackLanguage)),
    // Literals, not t.UnionEnum: its default would make every update leaving the role out set it to `main`.
    role: t.Optional(
      t.Union([
        t.Literal("main"),
        t.Literal("alternate"),
        t.Literal("description"),
        t.Literal("dub"),
        t.Literal("commentary"),
      ]),
    ),
    isDefault: t.Optional(t.Boolean({ description: "`true` makes it the track players start with" })),
  },
  { minProperties: 1 },
);

export const AudioTrackStatusResponse = t.Object({ status: t.String(), audioTrackId: t.String() });

export const ReplaceVideoBody = t.Object({
  filename: t.String({ minLength: 1, maxLength: 255, description: "Name of the new file" }),
});

export const ReplaceVideoResponse = t.Object({
  replacementId: t.String({
    description: "Upload the new file with the multipart routes on this id (`/v1/videos/{replacementId}/multipart/*`)",
  }),
  status: t.Literal("draft"),
});

export const RetryVideoResponse = t.Object({
  status: t.Literal("queued"),
  videoId: t.String(),
});

export const AiRerunResponse = t.Object({
  status: t.Literal("queued"),
  stages: t.Array(AiStageName),
});

const CaptionLanguage = t.String({
  pattern: LANGUAGE_PATTERN,
  description: "BCP 47 language tag of the track, e.g. `en` or `pt-BR`",
});

export const CaptionTrackParams = t.Object({
  id: t.String({ pattern: "^vid_" }),
  language: CaptionLanguage,
});

// Storage keys stay internal; the file is reachable through a presigned URL only.
export const CaptionTrackResponse = t.Object({
  language: t.String({ description: "BCP 47 language tag, e.g. `en`" }),
  label: t.String({ description: "What players show in their captions menu" }),
  source: t.UnionEnum(CAPTION_SOURCES, {
    description: "`generated` from the transcript, `translated` from another track, or `uploaded`",
  }),
  kind: t.UnionEnum(CAPTION_KINDS, {
    description: "`subtitles` (the dialogue) or `captions` (closed captions for deaf and hard-of-hearing viewers, SDH)",
  }),
  default: t.Boolean({ description: "Players show this track without the viewer turning captions on" }),
  forced: t.Boolean({ description: "Forced narrative: shown whatever the viewer picked" }),
  reviewed: t.Boolean({
    description:
      "A person checked the track: they uploaded or edited it, or marked it reviewed. Machine-made tracks start unreviewed.",
  }),
  reviewedAt: t.Nullable(t.Date({ description: "When it was reviewed; null while unreviewed" })),
  reviewedBy: t.Nullable(
    t.String({ description: "The user who reviewed it; null while unreviewed or when an API key did" }),
  ),
  url: t.String({ description: "Presigned WebVTT URL" }),
  createdAt: t.Date(),
  updatedAt: t.Date(),
});

export const UpdateCaptionsBody = t.Object(
  {
    label: t.Optional(
      t.String({ minLength: 1, maxLength: 100, description: "What players show in their captions menu" }),
    ),
    // Not t.UnionEnum: it defaults to its first value, so leaving kind out would reset it to subtitles.
    kind: t.Optional(
      t.Union([t.Literal("subtitles"), t.Literal("captions")], {
        description: "`subtitles`, or `captions` for SDH",
      }),
    ),
    default: t.Optional(
      t.Boolean({ description: "Make this the video's default track; `true` clears the flag on the others" }),
    ),
    forced: t.Optional(t.Boolean({ description: "Forced narrative" })),
    reviewed: t.Optional(
      t.Boolean({ description: "Mark the track reviewed by you (`true`) or back to unreviewed (`false`)" }),
    ),
  },
  { description: "Only the fields sent change; an empty body changes nothing" },
);

export const CaptionTrackListResponse = t.Object({
  captions: t.Array(CaptionTrackResponse),
});

export const UploadCaptionsBody = t.Object({
  language: CaptionLanguage,
  label: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 100,
      description: "What players show in their captions menu. Defaults to the language's name, e.g. `English`.",
    }),
  ),
  vtt: t.Optional(
    t.String({
      minLength: 1,
      maxLength: MAX_CAPTIONS_BYTES,
      description: "The WebVTT file's contents, at most 1 MB. Send this or `srt`.",
    }),
  ),
  srt: t.Optional(
    t.String({
      minLength: 1,
      maxLength: MAX_CAPTIONS_BYTES,
      description: "A SubRip (SRT) file's contents, at most 1 MB; stored as WebVTT. Send this or `vtt`.",
    }),
  ),
  reviewed: t.Optional(
    t.Boolean({ description: "Whether a person checked the file. Default `true`: an upload counts as reviewed." }),
  ),
});

const EditableCueSchema = t.Object({
  start: t.Number({ minimum: 0, description: "Seconds from the start" }),
  end: t.Number({ minimum: 0, description: "Seconds from the start; after `start`" }),
  text: t.String({ minLength: 1, maxLength: MAX_CUE_TEXT, description: "The cue's text; line breaks allowed" }),
  settings: t.Optional(t.String({ maxLength: 200, description: "WebVTT cue settings such as `line:90% align:start`" })),
});

export const CaptionCuesResponse = t.Object({
  language: t.String(),
  label: t.String(),
  cues: t.Array(EditableCueSchema),
});

export const SaveCaptionCuesBody = t.Object({
  cues: t.Array(EditableCueSchema, {
    minItems: 1,
    maxItems: MAX_CUES,
    description: "Every cue of the track, in any order; they are stored sorted by start time",
  }),
  label: t.Optional(
    t.String({ minLength: 1, maxLength: 100, description: "New label; the track keeps its own when left out" }),
  ),
  reviewed: t.Optional(t.Boolean({ description: "Whether the edit counts as a review. Default `true`." })),
});

export const CaptionFileQuery = t.Object({
  format: t.Optional(
    t.Union([t.Literal("vtt"), t.Literal("srt")], { description: "`vtt` (default) or `srt` (SubRip)" }),
  ),
});

export const TranslateCaptionsBody = t.Object({
  languages: t.Array(CaptionLanguage, {
    minItems: 1,
    maxItems: 20,
    description: "Languages to translate the captions into, at most 20",
  }),
});

export const TranslateCaptionsResponse = t.Object({
  status: t.Literal("queued"),
  languages: t.Array(t.String(), {
    description:
      "The languages queued. Ones that need no translation (the source track's language, or one with uploaded captions) are left out.",
  }),
});

export const DeleteCaptionsResponse = t.Object({
  status: t.Literal("deleted"),
  language: t.String(),
});

// Extra playback IDs (MKT-30)
const _playbackIdSelect = createSelectSchema(videoPlaybackIds);

export const PlaybackIdResponse = t.Composite([
  t.Pick(_playbackIdSelect, ["id", "policy", "label", "createdAt"]),
  t.Object({
    default: t.Boolean({
      description: "True for the video's own playback ID, whose policy its visibility sets; it cannot be revoked.",
    }),
  }),
]);

export const PlaybackIdListResponse = t.Object({ playbackIds: t.Array(PlaybackIdResponse) });

export const CreatePlaybackIdBody = t.Object({
  policy: t.UnionEnum(PLAYBACK_POLICIES, {
    description: "`public` plays with the ID alone; `signed` needs a playback token for this ID.",
  }),
  label: t.Optional(t.String({ maxLength: 100, description: "Where the ID is used, to tell IDs apart" })),
});

export const TranscodeLogResponse = t.Object({
  lines: t.Array(t.Object({ at: t.String({ description: "ISO 8601" }), message: t.String() })),
});

/** Largest poster image, in megabytes. */
export const MAX_POSTER_MB = 5;

export const PosterBody = t.Object({
  image: t.File({
    maxSize: MAX_POSTER_MB * 1024 * 1024,
    description: `A JPEG, PNG or WebP image of at most ${String(MAX_POSTER_MB)} MB, sent as \`multipart/form-data\``,
  }),
});

export const ChaptersBody = t.Object({
  chapters: t.Array(
    t.Object({
      start: t.Number({ minimum: 0, description: "Seconds from the start" }),
      title: t.String({ minLength: 1, maxLength: 200 }),
    }),
    { maxItems: MAX_CHAPTERS, description: "Every chapter, in any order; an empty list removes them" },
  ),
});

export const SummaryBody = t.Object({
  short: t.String({ maxLength: 500, description: "One or two sentences" }),
  text: t.String({ minLength: 1, maxLength: 20_000 }),
  keyPoints: t.Array(t.String({ minLength: 1, maxLength: 500 }), { maxItems: 50 }),
});

export const NotifyBody = t.Object({
  enabled: t.Boolean({ description: "Email you once this video is ready" }),
});

export const PlaybackIdParams = t.Object({
  id: t.String({ pattern: "^vid_" }),
  playbackId: t.String({ minLength: 1, maxLength: 64 }),
});

export const RevokedPlaybackIdResponse = t.Object({ status: t.Literal("revoked"), playbackId: t.String() });

// Share links (WEB-31)
const _shareLinkSelect = createSelectSchema(shareLinks);

export const ShareLinkResponse = t.Composite([
  t.Pick(_shareLinkSelect, ["id", "playbackId", "label", "expiresAt", "revokedAt", "createdAt"]),
  t.Object({
    createdBy: t.Nullable(
      t.Object(
        { name: t.String(), email: t.String() },
        { description: "Who made the link; null when an API key did, or once that account is deleted" },
      ),
    ),
  }),
]);

export const CreatedShareLinkResponse = t.Composite([
  ShareLinkResponse,
  t.Object({
    token: t.String({ description: "The playback token of the link. Shown only here: add it as `?token=`." }),
  }),
]);

export const ShareLinkListResponse = t.Object({ shareLinks: t.Array(ShareLinkResponse) });

export const CreateShareLinkBody = t.Optional(
  t.Object({
    label: t.Optional(t.String({ maxLength: 100, description: "Who the link is for, to tell links apart" })),
    ttlSeconds: t.Optional(TokenTtl),
    playbackId: t.Optional(TokenPlaybackId),
  }),
);

export const ShareLinkParams = t.Object({
  id: t.String({ pattern: "^vid_" }),
  linkId: t.String({ pattern: "^shl_" }),
});

export const RevokedShareLinksResponse = t.Object({
  status: t.Literal("revoked"),
  revoked: t.Integer({ description: "How many links this call revoked" }),
});
