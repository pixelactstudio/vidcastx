import { relations, sql } from "drizzle-orm";
import { boolean, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";
import { folders } from "./folder-schema";
import { PLAYBACK_POLICIES, videos, visibilityEnum } from "./video-schema";

/**
 * Where a live stream is in its life:
 * - `idle` — no encoder is connected; ready to go live.
 * - `connected` — an encoder is publishing, no playable output yet.
 * - `active` — the live worker produces segments; viewers can watch.
 * - `disconnected` — the encoder dropped; the session stays open for the reconnect window.
 * - `disabled` — refuses encoders until it is enabled again.
 */
export const LIVE_STREAM_STATUSES = ["idle", "connected", "active", "disconnected", "disabled"] as const;
export type LiveStreamStatus = (typeof LIVE_STREAM_STATUSES)[number];

export const liveStreamStatusEnum = pgEnum("live_stream_status", LIVE_STREAM_STATUSES);

/**
 * How the live worker turns the input into HLS:
 * - `standard` — the same H.264 quality ladder as on-demand video.
 * - `passthrough` — the encoder's stream as-is, no re-encode (cheapest).
 */
export const LIVE_STREAM_MODES = ["standard", "passthrough"] as const;
export type LiveStreamMode = (typeof LIVE_STREAM_MODES)[number];

export const liveStreamModeEnum = pgEnum("live_stream_mode", LIVE_STREAM_MODES);

/**
 * How far behind real time viewers are:
 * - `standard` — 2 s segments from the live worker (about 6–10 s behind).
 * - `low` — Low-Latency HLS packaged by MediaMTX (partial segments, blocking playlist reloads; about 2–4 s).
 */
export const LIVE_STREAM_LATENCIES = ["standard", "low"] as const;
export type LiveStreamLatency = (typeof LIVE_STREAM_LATENCIES)[number];

export const liveStreamLatencyEnum = pgEnum("live_stream_latency", LIVE_STREAM_LATENCIES);

/** Why a live session ended. */
export const LIVE_SESSION_END_REASONS = [
  /** The encoder went away and did not come back within the reconnect window. */
  "disconnected",
  /** `POST /v1/live-streams/:id/complete`. */
  "completed",
  /** The stream was disabled while live. */
  "disabled",
  /** The stream was deleted while live. */
  "deleted",
  /** Ingest or the live worker failed. */
  "error",
] as const;
export type LiveSessionEndReason = (typeof LIVE_SESSION_END_REASONS)[number];

export const liveSessionEndReasonEnum = pgEnum("live_session_end_reason", LIVE_SESSION_END_REASONS);

/**
 * A live stream: a long-lived ingest point an encoder (OBS, FFmpeg) publishes
 * to with its stream key, played through its own playback ID.
 */
export const liveStreams = pgTable(
  "live_stream",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("ls")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    /** Folder the recordings land in. */
    folderId: text("folder_id").references(() => folders.id, { onDelete: "set null" }),
    visibility: visibilityEnum("visibility").default("private").notNull(),
    /** Public, unguessable handle used in playback URLs (never the stream ID). */
    playbackId: text("playback_id")
      .notNull()
      .unique()
      .$defaultFn(() => generateId("pb")),
    /** Derived from `visibility`, as for videos: public streams play with the ID alone. */
    playbackPolicy: text("playback_policy", { enum: PLAYBACK_POLICIES })
      .notNull()
      .generatedAlwaysAs(sql`CASE WHEN "visibility" = 'public' THEN 'public' ELSE 'signed' END`),
    status: liveStreamStatusEnum("status").default("idle").notNull(),
    /**
     * When `status` last changed (set by the status move, not by other edits): the reconnect window
     * and the live worker's start timeout count from it.
     */
    statusChangedAt: timestamp("status_changed_at").defaultNow().notNull(),
    mode: liveStreamModeEnum("mode").default("standard").notNull(),
    /** Applies from the next session: a session keeps the latency it started with (`live_session.latency`). */
    latency: liveStreamLatencyEnum("latency").default("standard").notNull(),
    /** Hex SHA-256 of the stream key's secret part. The key itself is shown once, on create and on reset. */
    streamKeyHash: text("stream_key_hash").notNull(),
    /** Seconds an encoder may be gone before the session ends. */
    reconnectWindowSeconds: integer("reconnect_window_seconds").notNull().default(60),
    /**
     * Seconds of the stream viewers can seek back to while it is live (DVR); 0 is off (a short
     * sliding window only). At most `LIVE_DVR_MAX_SECONDS`, validated by the API.
     */
    dvrWindowSeconds: integer("dvr_window_seconds").notNull().default(0),
    /** Whether each session's recording becomes a video. */
    recordingEnabled: boolean("recording_enabled").notNull().default(true),
    /** The recordings' visibility; null: the stream's own (CFGO-03). */
    recordingVisibility: visibilityEnum("recording_visibility"),
    /** Live captions: speech-to-text a few seconds behind live, as a subtitles track. Costs per minute, so off by default. */
    liveCaptions: boolean("live_captions").notNull().default(false),
    /** ISO 639-1 code of the spoken language live captions transcribe. */
    liveCaptionsLanguage: text("live_captions_language").notNull().default("en"),
    /**
     * Whether viewers may also watch over WebRTC (WHEP, through MediaMTX): sub-second, but never
     * cached by a CDN and in one quality, so it suits small audiences. Off by default.
     */
    webrtcPlayback: boolean("webrtc_playback").notNull().default(false),
    /** The caller's own ID (≤128 chars, validated by the API); not unique. */
    externalId: text("external_id"),
    /** Opaque caller data (≤1,000 chars, validated by the API), stored and returned untouched. */
    passthrough: text("passthrough"),
    /**
     * The ingest server (MediaMTX) the stream publishes to, an ID from the API's
     * configuration. Chosen on create and kept: encoders are set up with that
     * server's address. Null for streams created before placement existed.
     */
    ingestServerId: text("ingest_server_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("live_stream_orgId_idx").on(table.orgId),
    index("live_stream_status_idx").on(table.status),
    // Placement counts the streams of each ingest server.
    index("live_stream_ingestServerId_idx").on(table.ingestServerId),
    index("live_stream_folderId_idx").on(table.folderId),
    index("live_stream_createdBy_idx").on(table.createdBy),
    index("live_stream_orgId_externalId_idx").on(table.orgId, table.externalId),
    // Keyset pagination of the list: newest first, id breaks ties.
    index("live_stream_orgId_createdAt_id_idx").on(
      table.orgId,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
  ],
);

/** One period a live stream was live: from the encoder connecting until the session ends. */
export const liveSessions = pgTable(
  "live_session",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("lss")),
    liveStreamId: text("live_stream_id")
      .notNull()
      .references(() => liveStreams.id, { onDelete: "cascade" }),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    endedAt: timestamp("ended_at"),
    endReason: liveSessionEndReasonEnum("end_reason"),
    /** A short public explanation of an `error` end (no internal detail), null otherwise. */
    endMessage: text("end_message"),
    /** The stream's latency when the session opened: what the live worker and playback use for it. */
    latency: liveStreamLatencyEnum("latency").default("standard").notNull(),
    /**
     * Whether this session's recording becomes a video: the stream's
     * `recordingEnabled` when the session opened (changes apply from the next session).
     */
    recordingEnabled: boolean("recording_enabled").notNull().default(true),
    /**
     * How many times the encoder has connected in this session: 1 when it
     * opens, one more for each reconnect within the window. Each connection
     * gets its own live worker job.
     */
    connections: integer("connections").notNull().default(1),
    /**
     * The ingest server (MediaMTX) the session was published to: its
     * recording is on that server's volume, and only the live workers next to
     * it can save it. Null for sessions opened before servers were noted.
     */
    ingestServerId: text("ingest_server_id"),
    /** The most viewers counted at once during the session; null when none was ever counted. */
    peakViewers: integer("peak_viewers"),
    /** The video the session's recording became (L7). */
    recordingVideoId: text("recording_video_id").references(() => videos.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("live_session_streamId_startedAt_id_idx").on(
      table.liveStreamId,
      table.startedAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    // Deleting a video sets this to null: without an index every delete scans the table.
    index("live_session_recordingVideoId_idx").on(table.recordingVideoId),
    // At most one open session per stream.
    uniqueIndex("live_session_open_uidx")
      .on(table.liveStreamId)
      .where(sql`${table.endedAt} IS NULL`),
  ],
);

/**
 * Where a simulcast target is, as the live worker last reported it:
 * - `idle` — not forwarding: the stream is not live, or the target is disabled.
 * - `starting` — the worker is connecting to the target.
 * - `live` — the stream is being forwarded to the target.
 * - `retrying` — the connection dropped; the worker tries again after a backoff.
 * - `failed` — the worker gave up after repeated failures (until the target changes or the next session).
 */
export const SIMULCAST_TARGET_STATUSES = ["idle", "starting", "live", "retrying", "failed"] as const;
export type SimulcastTargetStatus = (typeof SIMULCAST_TARGET_STATUSES)[number];

export const simulcastTargetStatusEnum = pgEnum("simulcast_target_status", SIMULCAST_TARGET_STATUSES);

/**
 * Another platform (YouTube, Twitch, any RTMP or RTMPS server) a live stream
 * is forwarded to while it is live, without re-encoding.
 */
export const simulcastTargets = pgTable(
  "simulcast_target",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("sct")),
    liveStreamId: text("live_stream_id")
      .notNull()
      .references(() => liveStreams.id, { onDelete: "cascade" }),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** A label such as "YouTube". */
    name: text("name").notNull(),
    /** The platform's server, `rtmp://…` or `rtmps://…`, without the stream key. */
    url: text("url").notNull(),
    /**
     * The platform's stream key, AES-256-GCM encrypted with `SIMULCAST_ENCRYPTION_KEY`
     * (`apps/api/src/live/simulcast-crypto.ts`). Never returned; only the live worker gets it in clear.
     */
    streamKeyEncrypted: text("stream_key_encrypted").notNull(),
    /** The key's last characters, shown masked so people can tell keys apart. */
    streamKeyHint: text("stream_key_hint").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    status: simulcastTargetStatusEnum("status").default("idle").notNull(),
    /** Why the last attempt failed (secrets removed), while `retrying` or `failed`. */
    lastError: text("last_error"),
    /**
     * How many times someone asked to reconnect the target (the reconnect route, or saving a `failed`
     * one). The live worker restarts its forwarder when the number changes, even with the same URL.
     */
    reconnects: integer("reconnects").notNull().default(0),
    statusChangedAt: timestamp("status_changed_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("simulcast_target_liveStreamId_createdAt_idx").on(table.liveStreamId, table.createdAt)],
);

export const liveStreamsRelations = relations(liveStreams, ({ one, many }) => ({
  organization: one(organization, {
    fields: [liveStreams.orgId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [liveStreams.createdBy],
    references: [user.id],
  }),
  folder: one(folders, {
    fields: [liveStreams.folderId],
    references: [folders.id],
  }),
  sessions: many(liveSessions),
  simulcastTargets: many(simulcastTargets),
}));

export const liveSessionsRelations = relations(liveSessions, ({ one }) => ({
  liveStream: one(liveStreams, {
    fields: [liveSessions.liveStreamId],
    references: [liveStreams.id],
  }),
  organization: one(organization, {
    fields: [liveSessions.orgId],
    references: [organization.id],
  }),
  recordingVideo: one(videos, {
    fields: [liveSessions.recordingVideoId],
    references: [videos.id],
  }),
}));

export const simulcastTargetsRelations = relations(simulcastTargets, ({ one }) => ({
  liveStream: one(liveStreams, {
    fields: [simulcastTargets.liveStreamId],
    references: [liveStreams.id],
  }),
  organization: one(organization, {
    fields: [simulcastTargets.orgId],
    references: [organization.id],
  }),
}));
