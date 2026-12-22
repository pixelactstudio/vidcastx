import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";

const _liveStreamSelect = createSelectSchema(liveStreams);
const _liveSessionSelect = createSelectSchema(liveSessions);

// Public live stream shape: an explicit allowlist (fail closed). `orgId`,
// `createdBy` and `streamKeyHash` never leave the API.
export const LiveStreamResponse = t.Composite([
  t.Pick(_liveStreamSelect, [
    "id",
    "name",
    "folderId",
    "visibility",
    "status",
    "mode",
    "latency",
    "playbackId",
    "playbackPolicy",
    "reconnectWindowSeconds",
    "dvrWindowSeconds",
    "recordingEnabled",
    "recordingVisibility",
    "liveCaptions",
    "liveCaptionsLanguage",
    "webrtcPlayback",
    "externalId",
    "passthrough",
    "createdAt",
    "updatedAt",
  ]),
  t.Object({
    // API playback proxy URL (master.m3u8); signed streams need `?token=`.
    playbackUrl: t.String(),
    ingest: t.Object(
      {
        serverId: t.String({
          description:
            "The ingest server the stream publishes to. Chosen when the stream is created and kept; one install may run several.",
        }),
        rtmpUrl: t.String({ description: 'RTMP server: OBS\'s "Server" field.' }),
        rtmpsUrl: t.Nullable(t.String({ description: "RTMPS server; null when the install has no certificate." })),
        srtUrl: t.String({ description: "SRT server." }),
      },
      { description: "Where encoders connect. The stream key is passed as the connection's password." },
    ),
  }),
]);

/** Returned on create and on reset: the only times the stream key is visible. */
export const LiveStreamWithKeyResponse = t.Composite([
  LiveStreamResponse,
  t.Object({
    streamKey: t.String({
      description: "`<live stream id>_<secret>`. Shown only now; reset it to get a new one.",
    }),
    publish: t.Object(
      {
        obsStreamKey: t.String({ description: 'OBS\'s "Stream Key" field, with `ingest.rtmpUrl` as the server.' }),
        rtmpPublishUrl: t.String({ description: "Full RTMP URL for FFmpeg and other tools." }),
        rtmpsPublishUrl: t.Nullable(t.String({ description: "Full RTMPS URL; null without a certificate." })),
        srtPublishUrl: t.String({ description: "Full SRT URL (stream ID included)." }),
      },
      { description: "Ready-made publish settings with the stream key in them. Shown only now." },
    ),
  }),
]);

export const LiveSessionResponse = t.Pick(_liveSessionSelect, [
  "id",
  "liveStreamId",
  "startedAt",
  "endedAt",
  "endReason",
  "endMessage",
  "latency",
  "peakViewers",
  "recordingVideoId",
]);

/** A session as the lists return it: a webhook's `live_session.ended` has no `recordingStatus`. */
const ListedLiveSessionResponse = t.Composite([
  LiveSessionResponse,
  t.Object({
    recordingStatus: t.Union([t.Literal("none"), t.Literal("pending"), t.Literal("ready"), t.Literal("failed")], {
      description:
        "`none`: the session was not recorded, or its video was deleted; `pending`: being recorded, saved or processed; `failed`: it could not be saved or processed",
    }),
  }),
]);

/** A stream as the list and the detail return it: with who is watching and how its sessions went. */
export const LiveStreamWithActivityResponse = t.Composite([
  LiveStreamResponse,
  t.Object({
    viewers: t.Nullable(
      t.Integer({
        minimum: 0,
        description:
          "Distinct viewers (by address and browser) who played the stream in the last 30 seconds, plus its WebRTC viewers. Null while the stream is not live, and when it cannot be counted.",
      }),
    ),
    sessionCount: t.Integer({ minimum: 0, description: "How many times the stream has gone live." }),
    lastSession: t.Nullable(ListedLiveSessionResponse),
  }),
]);

const Name = t.String({ minLength: 1, maxLength: 200 });
const FolderId = t.Nullable(t.String({ pattern: "^fld_", description: "Folder the recordings are saved in." }));
const Visibility = t.Union([t.Literal("private"), t.Literal("public")], {
  description: "`public` plays with the playback ID alone; `private` needs a signed playback token.",
});
const Mode = t.Union([t.Literal("standard"), t.Literal("passthrough")]);
const Latency = t.Union([t.Literal("standard"), t.Literal("low")], {
  description:
    "`standard` (default): 2 s segments, viewers about 6–10 s behind. `low`: Low-Latency HLS, about 2–4 s behind. Applies from the next session.",
});
const ReconnectWindowSeconds = t.Integer({
  minimum: 0,
  maximum: 1800,
  description: "Seconds an encoder may be gone before the session ends. Default 60.",
});
const LiveCaptions = t.Boolean({
  description:
    "Live captions: speech-to-text a few seconds behind live, as a WebVTT subtitles track. Billed by the speech-to-text provider per minute of stream, so off by default; refused (400) when no provider is configured, and with `latency: low` (captions trail live by more than low latency does). Applies from the next session.",
});
const LiveCaptionsLanguage = t.String({
  pattern: "^[a-z]{2}$",
  description: "ISO 639-1 code of the spoken language live captions transcribe. Default `en`.",
});
// The upper bound is the install's `LIVE_DVR_MAX_SECONDS`, checked by the service (it is runtime configuration).
const DvrWindowSeconds = t.Integer({
  minimum: 0,
  description:
    "Seconds viewers can seek back while the stream is live (DVR). 0 (the default) turns it off. At most the server's `LIVE_DVR_MAX_SECONDS` (4 hours unless configured otherwise). Applies from the next session.",
});
const ExternalId = t.String({
  minLength: 1,
  maxLength: 128,
  description: "Your own ID for this stream, such as a record ID in your app. Not unique.",
});
const Passthrough = t.String({
  maxLength: 1000,
  description: "Up to 1,000 characters of your own data, stored and returned untouched.",
});

export const CreateLiveStreamBody = t.Object({
  name: Name,
  folderId: t.Optional(FolderId),
  visibility: t.Optional(Visibility),
  mode: t.Optional(Mode),
  latency: t.Optional(Latency),
  reconnectWindowSeconds: t.Optional(ReconnectWindowSeconds),
  dvrWindowSeconds: t.Optional(DvrWindowSeconds),
  recordingEnabled: t.Optional(t.Boolean()),
  recordingVisibility: t.Optional(
    t.Union([Visibility, t.Null()], {
      description:
        "Visibility of the videos the sessions' recordings become; null (the default) takes the stream's `visibility`. Set `private` to review a public stream's replay before publishing it.",
    }),
  ),
  liveCaptions: t.Optional(LiveCaptions),
  liveCaptionsLanguage: t.Optional(LiveCaptionsLanguage),
  webrtcPlayback: t.Optional(
    t.Boolean({
      description:
        "Also offer sub-second playback over WebRTC (WHEP) while live, next to HLS. Not cached by a CDN and in the encoder's one quality, so it suits small audiences; needs WebRTC set up on the install. Default false.",
    }),
  ),
  externalId: t.Optional(t.Nullable(ExternalId)),
  passthrough: t.Optional(t.Nullable(Passthrough)),
});

export const UpdateLiveStreamBody = t.Partial(CreateLiveStreamBody);

export const ListLiveStreamsQuery = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, default: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 10 })),
  cursor: t.Optional(
    t.String({ minLength: 1, description: "`nextCursor` from the previous page. Takes precedence over `page`." }),
  ),
  // Not t.UnionEnum: it defaults to its first value, which would filter every list to idle streams.
  status: t.Optional(
    t.Union([
      t.Literal("idle"),
      t.Literal("connected"),
      t.Literal("active"),
      t.Literal("disconnected"),
      t.Literal("disabled"),
    ]),
  ),
  live: t.Optional(
    t.BooleanString({ description: "`true`: only streams with an encoder (`connected`, `active`, `disconnected`)" }),
  ),
  q: t.Optional(t.String({ minLength: 1, maxLength: 200, description: "Only streams whose name contains this text" })),
  sort: t.Optional(
    t.Union([t.Literal("newest"), t.Literal("state")], {
      description:
        "`newest` by default. `state`: live streams first, then reconnecting, connected and all others, each newest first. A `cursor` belongs to the sort it came from.",
    }),
  ),
  folderId: t.Optional(t.String({ pattern: "^fld_" })),
  externalId: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
  createdAfter: t.Optional(
    t.String({ format: "date-time", description: "Only streams created strictly after this time (ISO 8601)." }),
  ),
  createdBefore: t.Optional(
    t.String({ format: "date-time", description: "Only streams created strictly before this time (ISO 8601)." }),
  ),
});

export const LiveStreamListResponse = t.Object({
  page: t.Numeric(),
  limit: t.Numeric(),
  total: t.Numeric(),
  nextCursor: t.Nullable(t.String({ description: "Pass as `cursor` for the next page; null on the last page." })),
  liveStreams: t.Array(LiveStreamWithActivityResponse),
});

export const ListLiveSessionsQuery = t.Object({
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 20 })),
  cursor: t.Optional(t.String({ minLength: 1, description: "`nextCursor` from the previous page." })),
});

export const LiveSessionListResponse = t.Object({
  nextCursor: t.Nullable(t.String({ description: "Pass as `cursor` for the next page; null on the last page." })),
  sessions: t.Array(ListedLiveSessionResponse),
});

const LiveStreamStatus = t.Union([
  t.Literal("idle"),
  t.Literal("connected"),
  t.Literal("active"),
  t.Literal("disconnected"),
  t.Literal("disabled"),
]);

export const LiveStreamHealthResponse = t.Object({
  status: LiveStreamStatus,
  framesInError: t.Nullable(
    t.Integer({
      minimum: 0,
      description:
        "Frames of the encoder's stream the ingest server could not read since the encoder connected. Null while the stream is not live, or when the ingest server cannot say.",
    }),
  ),
  bitrateHistory: t.Array(t.Object({ at: t.String({ format: "date-time" }), kbps: t.Number() }), {
    description:
      "The video's bitrate over the last 10 minutes of the session, sampled about every 10 seconds, oldest first.",
  }),
  health: t.Nullable(
    t.Object(
      {
        measuredAt: t.String({ format: "date-time", description: "When the sample was taken." }),
        sampleSeconds: t.Number({ description: "Seconds of the stream the sample read." }),
        width: t.Nullable(t.Integer()),
        height: t.Nullable(t.Integer()),
        frameRate: t.Nullable(t.Number({ description: "Frames per second." })),
        videoBitrateKbps: t.Nullable(t.Number({ description: "The video's bitrate in kbit/s." })),
        keyframeIntervalSeconds: t.Nullable(
          t.Number({ description: "Average seconds between keyframes; null with fewer than two in the sample." }),
        ),
      },
      { description: "What the encoder sends, measured from a few seconds of its video." },
    ),
    {
      description:
        "Null while the stream is not live, and for the first seconds of a session while the first sample is taken.",
    },
  ),
});

export const LiveStreamIdParam = t.Object({
  id: t.String({ pattern: "^ls_" }),
});

export const DeleteLiveStreamResponse = t.Object({
  status: t.Literal("deleted"),
  id: t.String(),
});

export const PublishTokenBody = t.Optional(
  t.Object({
    ttlSeconds: t.Optional(
      t.Integer({
        minimum: 30,
        maximum: 60 * 60,
        description: "How long the token can start a session, in seconds (default 300). A session outlives it.",
      }),
    ),
  }),
);

export const PublishTokenResponse = t.Object({
  token: t.String({ description: "Send as `Authorization: Bearer <token>` with the WHIP request." }),
  expiresAt: t.String({ format: "date-time" }),
  whipUrl: t.String({ description: "POST the SDP offer here (`Content-Type: application/sdp`)." }),
  iceServers: t.Array(
    t.Object({
      urls: t.Array(t.String()),
      username: t.Optional(t.String()),
      credential: t.Optional(t.String()),
    }),
    {
      description:
        "Pass as `RTCConfiguration.iceServers`. Empty unless the install runs a TURN or STUN server; TURN credentials last 12 hours.",
    },
  ),
});

/** This server's live limits, for clients that offer the settings (the dashboard's create form). */
export const LiveStreamLimitsResponse = t.Object({
  dvrMaxSeconds: t.Integer({
    minimum: 0,
    description:
      "The longest `dvrWindowSeconds` a stream may set (`LIVE_DVR_MAX_SECONDS`, or the organization's own limit); 0: DVR is off.",
  }),
  maxLiveStreams: t.Integer({
    minimum: 1,
    description: "Live streams the organization may have (`LIVE_MAX_STREAMS_PER_ORG`, or its own limit).",
  }),
  maxSimulcastTargets: t.Integer({
    minimum: 1,
    description:
      "Simulcast targets one stream may have (`LIVE_MAX_SIMULCAST_TARGETS`, or the organization's own limit).",
  }),
});

export { CodedErrorResponse as ErrorResponse } from "@server/lib/refusal";

/** The browser's upload speed test: the file is read and thrown away. */
export const UploadTestBody = t.Object({ file: t.File({ maxSize: "2m" }) });

export const UploadTestResponse = t.Object({ bytes: t.Integer({ minimum: 0 }) });
