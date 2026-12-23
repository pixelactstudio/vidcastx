import type { ListCursor, RankedCursor } from "@server/modules/v1/videos/list-cursor";
import type { LiveStreamLatency, LiveStreamMode, LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";
import { aiCapabilities, aiConfig } from "@server/ai/config";
import { likePattern } from "@server/ai/search";
import { closeOpenSession } from "@server/live/lifecycle";
import { placeNewStream } from "@server/live/placement";
import { presentLiveSession, presentLiveStream, presentLiveStreamWithKey } from "@server/live/presenter";
import { liveSettings } from "@server/live/settings";
import { generateStreamKey } from "@server/live/stream-key";
import { countLiveViewers } from "@server/live/viewers";
import { resolveOrgLimits } from "@server/modules/v1/organization-limits/service";
import { resolveOrgDefaults } from "@server/modules/v1/organization-settings/service";
import { encodeListCursor, encodeRankedCursor } from "@server/modules/v1/videos/list-cursor";

import { and, asc, desc, eq, gt, ilike, inArray, lt, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";

type LiveStream = typeof liveStreams.$inferSelect;
type LiveSession = typeof liveSessions.$inferSelect;
type VideoStatus = typeof videos.$inferSelect.status;

/** The settings a caller sets on create and changes on update. */
export interface LiveStreamSettings {
  name: string;
  folderId: string | null;
  visibility: "private" | "public";
  mode: LiveStreamMode;
  latency: LiveStreamLatency;
  reconnectWindowSeconds: number;
  dvrWindowSeconds: number;
  recordingEnabled: boolean;
  recordingVisibility: "private" | "public" | null;
  liveCaptions: boolean;
  liveCaptionsLanguage: string;
  webrtcPlayback: boolean;
  externalId: string | null;
  passthrough: string | null;
}

export interface ListLiveStreamsOptions {
  page: number;
  limit: number;
  /** `state`: live first, then reconnecting, connected and the rest, each newest first. */
  sort: "newest" | "state";
  /** With `sort: "state"` it carries the state's rank. */
  cursor?: ListCursor | RankedCursor;
  status?: LiveStreamStatus;
  /** Only streams with an encoder: connected, live or reconnecting. */
  live?: boolean;
  /** Text in the name. */
  q?: string;
  folderId?: string;
  externalId?: string;
  createdAfter?: Date;
  createdBefore?: Date;
}

const LIVE_CAPTIONS_UNAVAILABLE =
  "Live captions need a speech-to-text provider: set AI_STT_BASE_URL or AI_STT_API_KEY on the API and the live worker";

/** Live captions bill per minute of stream: they can only be turned on with speech-to-text configured. */
function liveCaptionsAvailable(): boolean {
  return aiCapabilities(aiConfig()).transcription;
}

const LOW_LATENCY_CAPTIONS =
  "Live captions need standard latency: they are transcribed a few seconds behind live, from segments a low-latency session does not write";

/** Live captions and low latency exclude each other, in the settings the stream ends up with. */
function lowLatencyCaptions(settings: { latency?: LiveStreamLatency; liveCaptions?: boolean }): boolean {
  return settings.latency === "low" && settings.liveCaptions === true;
}

async function folderBelongsToOrg(folderId: string, orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: folders.id })
    .from(folders)
    .where(and(eq(folders.id, folderId), eq(folders.orgId, orgId)))
    .limit(1);
  return Boolean(row);
}

/** Why `dvrWindowSeconds` is refused, or null when the install allows it. */
export function dvrWindowError(
  dvrWindowSeconds: number | undefined,
  dvrMaxSeconds: number = liveSettings.dvrMaxSeconds,
): string | null {
  if (dvrWindowSeconds === undefined || dvrWindowSeconds <= dvrMaxSeconds) return null;
  if (dvrMaxSeconds === 0) return "DVR is turned off on this server: dvrWindowSeconds must be 0";
  return `dvrWindowSeconds must be at most ${String(dvrMaxSeconds)} on this server`;
}

/** The next-page cursor: set when the query returned one row more than the page holds. */
function nextCursorOf(rows: { id: string; cursorAt: string }[], limit: number): string | null {
  const last = rows.slice(0, limit).at(-1);
  return rows.length > limit && last ? encodeListCursor({ at: last.cursorAt, id: last.id }) : null;
}

/** Where a stream's state puts it in the list sorted by state. */
const STATE_RANK = sql<number>`CASE ${liveStreams.status} WHEN 'active' THEN 0 WHEN 'disconnected' THEN 1 WHEN 'connected' THEN 2 ELSE 3 END`;

const LIVE_STATUSES: LiveStreamStatus[] = ["active", "disconnected", "connected"];

/** The rows after a cursor: older ones, and with a rank also every row of a later state. */
function afterListCursor(cursor: ListCursor | RankedCursor) {
  const older = sql`(${liveStreams.createdAt}, ${liveStreams.id}) < (${cursor.at}::timestamp, ${cursor.id})`;
  if (!("rank" in cursor)) return older;
  return sql`(${STATE_RANK} > ${cursor.rank}::int OR (${STATE_RANK} = ${cursor.rank}::int AND ${older}))`;
}

type RecordingStatus = "none" | "pending" | "ready" | "failed";

/** How a session's recording stands: a failed one has a video that never plays (`failed`), an unrecorded one none. */
function recordingStatus(session: LiveSession, videoStatus: VideoStatus | undefined): RecordingStatus {
  if (videoStatus === "ready" || videoStatus === "failed") return videoStatus;
  if (videoStatus !== undefined) return "pending";
  return session.recordingEnabled && session.endedAt === null ? "pending" : "none";
}

/** Sessions as the dashboard reads them: the public shape and how each recording stands. */
async function presentSessions(sessions: LiveSession[]) {
  const ids = sessions.map((session) => session.recordingVideoId).filter((id) => id !== null);
  const recordings =
    ids.length > 0
      ? await db.select({ id: videos.id, status: videos.status }).from(videos).where(inArray(videos.id, ids))
      : [];
  const statuses = new Map(recordings.map((video) => [video.id, video.status]));
  return sessions.map((session) => ({
    ...presentLiveSession(session),
    recordingStatus: recordingStatus(
      session,
      session.recordingVideoId === null ? undefined : statuses.get(session.recordingVideoId),
    ),
  }));
}

/**
 * The streams in their public shape, each with its latest session, its session count and, while
 * it is live, who is watching. Three queries for the whole page, not three per stream.
 */
export async function withActivity(streams: LiveStream[]) {
  if (streams.length === 0) return [];
  const ids = streams.map((stream) => stream.id);
  const [latest, counts] = await Promise.all([
    db
      .selectDistinctOn([liveSessions.liveStreamId])
      .from(liveSessions)
      .where(inArray(liveSessions.liveStreamId, ids))
      .orderBy(liveSessions.liveStreamId, desc(liveSessions.startedAt), desc(liveSessions.id)),
    db
      .select({ liveStreamId: liveSessions.liveStreamId, value: sql<number>`count(*)::int` })
      .from(liveSessions)
      .where(inArray(liveSessions.liveStreamId, ids))
      .groupBy(liveSessions.liveStreamId),
  ]);
  const presented = await presentSessions(latest);
  return Promise.all(
    streams.map(async (stream) => {
      const session = latest.find((row) => row.liveStreamId === stream.id);
      return {
        ...presentLiveStream(stream),
        viewers: session && session.endedAt === null ? await countLiveViewers(stream, session) : null,
        sessionCount: counts.find((row) => row.liveStreamId === stream.id)?.value ?? 0,
        lastSession: presented.find((row) => row.liveStreamId === stream.id) ?? null,
      };
    }),
  );
}

export const LiveStreamService = {
  /**
   * Create a stream and its first stream key; what the request leaves out
   * comes from the organization's defaults. The org's stream count and the
   * insert share a transaction holding a per-org advisory lock, so two
   * concurrent creates cannot both squeeze under `LIVE_MAX_STREAMS_PER_ORG`.
   */
  async create(orgId: string, createdBy: string | null, data: Partial<LiveStreamSettings> & { name: string }) {
    if (data.liveCaptions && !liveCaptionsAvailable()) {
      return { ok: false as const, code: 400 as const, error: LIVE_CAPTIONS_UNAVAILABLE };
    }
    if (lowLatencyCaptions(data)) return { ok: false as const, code: 400 as const, error: LOW_LATENCY_CAPTIONS };
    const limits = await resolveOrgLimits(orgId);
    const dvrError = dvrWindowError(data.dvrWindowSeconds, limits.liveDvrMaxSeconds);
    if (dvrError) return { ok: false as const, code: 400 as const, error: dvrError };
    if (data.folderId && !(await folderBelongsToOrg(data.folderId, orgId))) {
      return { ok: false as const, code: 400 as const, error: "Folder not found" };
    }
    const defaults = (await resolveOrgDefaults(orgId)).live;
    // The organization's default gives way to a requested low latency and to a server without speech-to-text.
    const liveCaptions = data.liveCaptions ?? (defaults.captions && data.latency !== "low" && liveCaptionsAvailable());
    const id = generateId("ls");
    const { streamKey, hash } = generateStreamKey(id);

    const stream = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('live_stream_limit'), hashtext(${orgId}))`);
      const [count] = await tx
        .select({ value: sql<number>`count(*)::int` })
        .from(liveStreams)
        .where(eq(liveStreams.orgId, orgId));
      if ((count?.value ?? 0) >= limits.maxLiveStreams) return null;
      // Sticky from now on: the encoder is set up with this server's address.
      const server = await placeNewStream(tx);

      const [row] = await tx
        .insert(liveStreams)
        .values({
          id,
          orgId,
          createdBy,
          name: data.name,
          folderId: data.folderId === undefined ? defaults.folderId : data.folderId,
          visibility: data.visibility ?? defaults.visibility,
          mode: data.mode ?? "standard",
          // Live captions need standard latency: a low-latency default gives way to them.
          latency: data.latency ?? (liveCaptions ? "standard" : defaults.latency),
          reconnectWindowSeconds: data.reconnectWindowSeconds ?? defaults.reconnectWindowSeconds,
          dvrWindowSeconds: data.dvrWindowSeconds ?? defaults.dvrWindowSeconds,
          recordingEnabled: data.recordingEnabled ?? defaults.recordingEnabled,
          recordingVisibility: data.recordingVisibility ?? null,
          liveCaptions,
          liveCaptionsLanguage: data.liveCaptionsLanguage ?? "en",
          webrtcPlayback: data.webrtcPlayback ?? false,
          externalId: data.externalId ?? null,
          passthrough: data.passthrough ?? null,
          streamKeyHash: hash,
          ingestServerId: server.id,
        })
        .returning();
      if (!row) throw new Error(`Insert of live stream ${id} returned no row`);
      return row;
    });
    if (!stream) {
      return {
        ok: false as const,
        code: 409 as const,
        error: `This organization already has the maximum of ${String(limits.maxLiveStreams)} live streams`,
      };
    }
    return { ok: true as const, stream: presentLiveStreamWithKey(stream, streamKey) };
  },

  /** An org's stream, or null when it has no such stream. */
  async get(id: string, orgId: string): Promise<LiveStream | null> {
    const stream = await db.query.liveStreams.findFirst({
      where: and(eq(liveStreams.id, id), eq(liveStreams.orgId, orgId)),
    });
    return stream ?? null;
  },

  /**
   * List an org's streams, newest first or by state, with optional filters. Pages by
   * `page` (offset) or `cursor` (keyset on the state's rank, creation time and id).
   */
  async list(orgId: string, query: ListLiveStreamsOptions) {
    const filters = and(
      eq(liveStreams.orgId, orgId),
      query.status ? eq(liveStreams.status, query.status) : undefined,
      query.live ? inArray(liveStreams.status, LIVE_STATUSES) : undefined,
      query.q ? ilike(liveStreams.name, likePattern(query.q)) : undefined,
      query.folderId ? eq(liveStreams.folderId, query.folderId) : undefined,
      query.externalId ? eq(liveStreams.externalId, query.externalId) : undefined,
      query.createdAfter ? gt(liveStreams.createdAt, query.createdAfter) : undefined,
      query.createdBefore ? lt(liveStreams.createdAt, query.createdBefore) : undefined,
    );
    const byState = query.sort === "state";

    const [rows, totalRow] = await Promise.all([
      db.query.liveStreams.findMany({
        where: and(filters, query.cursor ? afterListCursor(query.cursor) : undefined),
        orderBy: [...(byState ? [asc(STATE_RANK)] : []), desc(liveStreams.createdAt), desc(liveStreams.id)],
        // One extra row tells whether another page follows.
        limit: query.limit + 1,
        offset: query.cursor ? 0 : (query.page - 1) * query.limit,
        extras: {
          cursorAt: sql<string>`${liveStreams.createdAt}::text`.as("cursor_at"),
          rank: STATE_RANK.as("state_rank"),
        },
      }),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(liveStreams)
        .where(filters),
    ]);

    const pageRows = rows.slice(0, query.limit);
    const last = rows.length > query.limit ? pageRows.at(-1) : undefined;
    const cursorOf = ({ cursorAt: at, id, rank }: (typeof rows)[number]) =>
      byState ? encodeRankedCursor({ rank, at, id }) : encodeListCursor({ at, id });
    return {
      liveStreams: await withActivity(pageRows.map(({ cursorAt: _cursorAt, rank: _rank, ...stream }) => stream)),
      total: totalRow[0]?.count ?? 0,
      nextCursor: last ? cursorOf(last) : null,
    };
  },

  /** Change a stream's settings. Mode, DVR, recording and live caption changes apply from the next session. */
  async update(stream: LiveStream, patch: Partial<LiveStreamSettings>) {
    if (patch.liveCaptions && !liveCaptionsAvailable()) return { ok: false as const, error: LIVE_CAPTIONS_UNAVAILABLE };
    if (lowLatencyCaptions({ ...stream, ...patch })) return { ok: false as const, error: LOW_LATENCY_CAPTIONS };
    const dvrError = dvrWindowError(
      patch.dvrWindowSeconds,
      patch.dvrWindowSeconds === undefined ? undefined : (await resolveOrgLimits(stream.orgId)).liveDvrMaxSeconds,
    );
    if (dvrError) return { ok: false as const, error: dvrError };
    if (patch.folderId && !(await folderBelongsToOrg(patch.folderId, stream.orgId))) {
      return { ok: false as const, error: "Folder not found" };
    }
    const [updated] = await db
      .update(liveStreams)
      .set(patch)
      .where(and(eq(liveStreams.id, stream.id), eq(liveStreams.orgId, stream.orgId)))
      .returning();
    if (!updated) throw new Error(`Update of live stream ${stream.id} returned no row`);
    return { ok: true as const, stream: presentLiveStream(updated) };
  },

  /**
   * Replace the stream key; the old key stops working at once. An encoder
   * already publishing is not cut off: keys are checked when it connects.
   */
  async resetStreamKey(stream: LiveStream) {
    const { streamKey, hash } = generateStreamKey(stream.id);
    const [updated] = await db
      .update(liveStreams)
      .set({ streamKeyHash: hash })
      .where(and(eq(liveStreams.id, stream.id), eq(liveStreams.orgId, stream.orgId)))
      .returning();
    if (!updated) throw new Error(`Stream key reset of ${stream.id} returned no row`);
    return presentLiveStreamWithKey(updated, streamKey);
  },

  /**
   * Delete a stream and its sessions (saved recordings stay as videos). A
   * session still open is closed first with the reason `deleted`, and returned
   * so the caller can send `live_session.ended`. `unsavedRecordings` are the
   * videos of ended sessions whose recording was not saved yet (still drafts):
   * the caller discards them, as the recordings go with their sessions.
   */
  async delete(
    stream: LiveStream,
  ): Promise<{ deleted: LiveStream; endedSession: LiveSession | null; unsavedRecordings: string[] } | null> {
    return db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: liveStreams.id })
        .from(liveStreams)
        .where(and(eq(liveStreams.id, stream.id), eq(liveStreams.orgId, stream.orgId)))
        .for("update");
      if (!locked) return null;
      const endedSession = await closeOpenSession(tx, stream.id, "deleted");
      const unsaved = await tx
        .select({ id: videos.id })
        .from(liveSessions)
        .innerJoin(videos, eq(videos.id, liveSessions.recordingVideoId))
        .where(and(eq(liveSessions.liveStreamId, stream.id), eq(videos.status, "draft")));
      const [deleted] = await tx
        .delete(liveStreams)
        .where(and(eq(liveStreams.id, stream.id), eq(liveStreams.orgId, stream.orgId)))
        .returning();
      return deleted ? { deleted, endedSession, unsavedRecordings: unsaved.map((video) => video.id) } : null;
    });
  },

  /** A stream's sessions, newest first, keyset-paged on start time and id. */
  async listSessions(liveStreamId: string, query: { limit: number; cursor?: ListCursor }) {
    const afterCursor = query.cursor
      ? sql`(${liveSessions.startedAt}, ${liveSessions.id}) < (${query.cursor.at}::timestamp, ${query.cursor.id})`
      : undefined;
    const rows = await db.query.liveSessions.findMany({
      where: and(eq(liveSessions.liveStreamId, liveStreamId), afterCursor),
      orderBy: [desc(liveSessions.startedAt), desc(liveSessions.id)],
      limit: query.limit + 1,
      extras: { cursorAt: sql<string>`${liveSessions.startedAt}::text`.as("cursor_at") },
    });
    return {
      sessions: await presentSessions(rows.slice(0, query.limit).map(({ cursorAt: _cursorAt, ...session }) => session)),
      nextCursor: nextCursorOf(rows, query.limit),
    };
  },
};
