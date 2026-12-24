import { t } from "elysia";

import { AUDIO_TRACK_ROLES, STATIC_RENDITION_NAMES } from "@vidcastx/database/schema/media-schema";
import { EXTRA_CODECS } from "@vidcastx/queue/types";

/**
 * Response schemas for Internal (M2M) API
 * Exported to controller for proper type inference
 */
export const TokenResponse = t.Object({
  access_token: t.String(),
  token_type: t.Literal("Bearer"),
  expires_in: t.Numeric(),
});

export const ErrorResponse = t.Object({
  error: t.String(),
});

export const UpdateStatusResponse = t.Object({
  success: t.Boolean(),
});

/** One audio track of the source (TX-30), as the transcoder found and packaged it. */
const ReportedAudioTrack = t.Object({
  index: t.Integer({ minimum: 0, maximum: 63 }),
  language: t.Nullable(t.String({ minLength: 1, maxLength: 35 })),
  name: t.String({ minLength: 1, maxLength: 200 }),
  role: t.UnionEnum(AUDIO_TRACK_ROLES),
  channels: t.Integer({ minimum: 1, maximum: 64 }),
  isDefault: t.Boolean(),
  playlistKey: t.Nullable(t.String({ minLength: 1 })),
});

/** One download (MKT-07) as the transcoder made it, or why not. */
const ReportedStaticRendition = t.Object({
  name: t.UnionEnum(STATIC_RENDITION_NAMES),
  status: t.Union([t.Literal("ready"), t.Literal("skipped"), t.Literal("failed")]),
  key: t.Optional(t.String({ minLength: 1 })),
  bytes: t.Optional(t.Integer({ minimum: 0 })),
  width: t.Optional(t.Integer({ minimum: 0 })),
  height: t.Optional(t.Integer({ minimum: 0 })),
});

/**
 * Internal (M2M) API request schemas using TypeBox
 * For machine-to-machine authentication and video status updates
 */
export const InternalModel = {
  // OAuth2 Client Credentials request
  token: t.Object({
    clientId: t.String({ minLength: 1 }),
    clientSecret: t.String({ minLength: 1 }),
  }),

  // Video status update request
  updateProcessingStatus: t.Object({
    status: t.Union([t.Literal("processing"), t.Literal("ready"), t.Literal("failed")]),
    errorReason: t.Optional(t.String()),
    thumbnailKey: t.Optional(t.String()),
    previewKey: t.Optional(t.String()),
    playbackKey: t.Optional(t.String()),
    audioKey: t.Optional(t.String()),
    storyboardKey: t.Optional(t.String()),
    duration: t.Optional(t.Number()),
    resolution: t.Optional(t.String()),
    hasVideo: t.Optional(t.Boolean()),
    audioTracks: t.Optional(t.Array(ReportedAudioTrack, { maxItems: 64 })),
    staticRenditions: t.Optional(t.Array(ReportedStaticRendition, { maxItems: STATIC_RENDITION_NAMES.length })),
    // The AES-128 key of an encrypted ladder (MKT-04), hex.
    encryptionKey: t.Optional(t.String({ pattern: "^[0-9a-f]{32}$" })),
    codecs: t.Optional(t.Array(t.UnionEnum(EXTRA_CODECS), { uniqueItems: true })),
  }),

  // Downloads a `static_renditions` job made for a ready video (MKT-07)
  recordStaticRenditions: t.Object({
    renditions: t.Array(ReportedStaticRendition, { maxItems: STATIC_RENDITION_NAMES.length }),
  }),

  // How packaging an uploaded audio track went (MKT-09)
  recordAudioTrack: t.Union([
    t.Object({
      status: t.Literal("ready"),
      playlistKey: t.String({ minLength: 1 }),
      channels: t.Integer({ minimum: 1, maximum: 64 }),
    }),
    t.Object({ status: t.Literal("failed"), errorReason: t.String({ maxLength: 2000 }) }),
  ]),

  // What a running transcode found and did; `playbackKey` once its first rendition plays
  recordTranscode: t.Object({
    worker: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
    ffmpegVersion: t.Optional(t.String({ maxLength: 50 })),
    source: t.Optional(
      t.Object({
        codec: t.Nullable(t.String({ maxLength: 50 })),
        width: t.Integer({ minimum: 0 }),
        height: t.Integer({ minimum: 0 }),
        fps: t.Number({ minimum: 0 }),
        bytes: t.Integer({ minimum: 0 }),
      }),
    ),
    renditions: t.Optional(t.Array(t.String({ maxLength: 20 }), { maxItems: 32 })),
    duration: t.Optional(t.Integer({ minimum: 0 })),
    playbackKey: t.Optional(t.String({ minLength: 1 })),
  }),

  // Storyboard of a ready video, from a storyboard-only job
  recordStoryboard: t.Object({
    storyboardKey: t.String({ minLength: 1 }),
  }),
};
