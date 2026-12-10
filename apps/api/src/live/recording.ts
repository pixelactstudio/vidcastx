import type { LiveRecordingJobData, RecordingDiskReport } from "@vidcastx/queue/types";
import { markQueued } from "@server/ingest/ingest";
import { objectStorage } from "@server/lib/object-storage";
import { resolveOrgDefaults } from "@server/modules/v1/organization-settings/service";
import { emitVideoDeleted, emitVideoEvent } from "@server/modules/v1/videos/events";
import { RECORDING_FAILED_REASON } from "@server/modules/v1/videos/presenter";
import { tryCatch } from "@server/utils/try-catch";

import { and, eq, isNotNull, isNull, lt } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions } from "@vidcastx/database/schema/live-stream-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { liveRecordingQueueFor } from "@vidcastx/queue";
import { liveRecordingDiskKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { ingestServerOf } from "./placement";

/**
 * Recordings (L7): every live session's recording becomes a video.
 *
 * MediaMTX records each live stream to fMP4 segments on a volume it shares
 * with the live worker. When a session ends, the API creates the recording's
 * video in the same transaction (a `draft` in the stream's folder, with its
 * visibility, linked to the session as `recordingVideoId`, so
 * `live_session.ended` carries its ID) and queues a `live-recording` job. The
 * worker joins the session's segments without re-encoding, uploads the file to
 * the video's `raw/` key and reports back here: the video is then queued for
 * the transcoder like any upload, or fails. A session whose recording is off,
 * or whose stream was deleted, still gets a job, without a video: the worker
 * only deletes its segments.
 *
 * With several ingest servers, a session's segments are on the volume of the
 * MediaMTX it published to (`live_session.ingest_server_id`), so its job goes
 * to that server's queue (`liveRecordingQueueFor`), which only the live
 * workers sharing that volume consume.
 *
 * A recording becomes a video only while its session exists. Deleting a
 * stream deletes its sessions, and with them every recording still a draft
 * (`discardRecordingVideo`); a report that arrives after that finds no session
 * and discards the video too, so no draft is left behind.
 */

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type LiveSession = typeof liveSessions.$inferSelect;

/** What the recording video takes from its stream. */
export interface RecordingSource {
  orgId: string;
  name: string;
  folderId: string | null;
  visibility: "private" | "public";
  /** Overrides `visibility` for recordings when set (CFGO-03). */
  recordingVisibility: "private" | "public" | null;
  createdBy: string | null;
}

/** How long after its session ended a recording may stay a draft before the sweeper queues it again. */
export const RECORDING_STALL_MS = 2 * 60_000;
const SWEEP_BATCH = 50;

/** `My stream · 2026-12-09 14:03 UTC`: the stream's name and when the session started. */
export function recordingTitle(streamName: string, startedAt: Date): string {
  const when = startedAt.toISOString().slice(0, 16).replace("T", " ");
  return `${streamName} · ${when} UTC`;
}

/** Where the joined recording is uploaded: the video's source key, as for an upload. */
export function recordingKey(orgId: string, videoId: string): string {
  return `raw/${orgId}/${videoId}.mp4`;
}

/**
 * Create the draft video an ended session's recording becomes and link it
 * to the session. Runs in the transaction that closes the session. Returns
 * the session as it is now (unchanged when its recording is off).
 */
export async function attachRecordingVideo(
  tx: Transaction,
  session: LiveSession,
  stream: RecordingSource,
): Promise<LiveSession> {
  if (!session.recordingEnabled || session.recordingVideoId !== null) return session;
  const videoId = generateId("vid");
  const { recordingVisibility } = (await resolveOrgDefaults(stream.orgId, tx)).live;
  const visibility = stream.recordingVisibility ?? recordingVisibility ?? stream.visibility;
  await tx.insert(videos).values({
    id: videoId,
    orgId: stream.orgId,
    uploaderId: stream.createdBy,
    folderId: stream.folderId,
    title: recordingTitle(stream.name, session.startedAt),
    visibility,
    publishedAt: visibility === "public" ? new Date() : null,
    status: "draft",
    masterAccessUrl: recordingKey(stream.orgId, videoId),
  });
  const [linked] = await tx
    .update(liveSessions)
    .set({ recordingVideoId: videoId })
    .where(eq(liveSessions.id, session.id))
    .returning();
  if (!linked) throw new Error(`Live session ${session.id} vanished while its recording was created`);
  return linked;
}

/** The job of an ended session. `withVideo: false` discards the recording whatever the session says. */
export function recordingJobData(session: LiveSession, options: { withVideo: boolean }): LiveRecordingJobData {
  const videoId = options.withVideo ? session.recordingVideoId : null;
  return {
    sessionId: session.id,
    streamId: session.liveStreamId,
    orgId: session.orgId,
    videoId,
    uploadKey: videoId === null ? null : recordingKey(session.orgId, videoId),
    startedAt: session.startedAt.toISOString(),
    endedAt: (session.endedAt ?? new Date()).toISOString(),
  };
}

/** The ingest server whose MediaMTX recorded the session. */
function recordedOn(session: Pick<LiveSession, "ingestServerId">): string {
  // Sessions opened before servers were noted on them ran on the only server there was.
  return session.ingestServerId ?? ingestServerOf({ ingestServerId: null }).id;
}

/**
 * Make sure the session has a job on the `live-recording` queue of the
 * server that recorded it: one waiting, delayed or running is left alone; a
 * failed one (or none) is (re)added.
 */
export async function ensureRecordingJob(serverId: string, data: LiveRecordingJobData): Promise<"queued" | "exists"> {
  const liveRecordingQueue = liveRecordingQueueFor(serverId);
  const existing = await liveRecordingQueue.getJob(data.sessionId);
  if (existing) {
    const state = await existing.getState();
    if (state !== "completed" && state !== "failed" && state !== "unknown") return "exists";
    await existing.remove();
  }
  await liveRecordingQueue.add("recording", data, { jobId: data.sessionId });
  return "queued";
}

/**
 * Queue an ended session's recording and announce its video. The session
 * has already ended: a Redis failure is logged, and the sweeper queues a
 * recording video that is still a draft later.
 */
export async function queueRecordingBestEffort(session: LiveSession, options: { withVideo: boolean }): Promise<void> {
  const data = recordingJobData(session, options);
  const [, error] = await tryCatch(ensureRecordingJob(recordedOn(session), data));
  if (error) console.error("[live] Could not queue the recording of session %s", session.id, error);
  if (data.videoId !== null) await emitVideoEvent("video.created", data.videoId);
}

/** What the live worker reports about a recording. */
export type RecordingReport = { outcome: "uploaded" } | { outcome: "failed"; reason: string };

export type RecordingReportResult = { ok: true; changed: boolean } | { ok: false; code: 404 | 409; error: string };

/** draft → failed with the client-safe recording reason, then tell the integrations. */
async function markRecordingFailed(videoId: string): Promise<boolean> {
  const [failed] = await db
    .update(videos)
    .set({ status: "failed", errorReason: RECORDING_FAILED_REASON })
    .where(and(eq(videos.id, videoId), eq(videos.status, "draft")))
    .returning({ id: videos.id });
  if (!failed) return false;
  await emitVideoEvent("video.failed", videoId);
  return true;
}

/**
 * Delete a recording's video while it is still a draft (its stream was
 * deleted before the recording was saved), with the file the worker may have
 * uploaded, and send `video.deleted`. The row goes first, so of two callers
 * racing (the stream's deletion and a late report) one does it. A video that
 * moved on (queued, or later) is a video like any other and stays.
 */
export async function discardRecordingVideo(videoId: string): Promise<boolean> {
  const [video] = await db
    .delete(videos)
    .where(and(eq(videos.id, videoId), eq(videos.status, "draft")))
    .returning();
  if (!video) return false;
  if (video.masterAccessUrl) {
    const [, error] = await tryCatch(objectStorage().deleteObject(video.masterAccessUrl));
    if (error) console.error("[live] Could not delete the uploaded recording of video %s", videoId, error);
  }
  await emitVideoDeleted(video);
  return true;
}

/** The same for several videos; a failure is logged and the rest still go. */
export async function discardRecordingVideos(videoIds: readonly string[]): Promise<void> {
  for (const videoId of videoIds) {
    const [, error] = await tryCatch(discardRecordingVideo(videoId));
    if (error) console.error("[live] Could not discard the recording video %s", videoId, error);
  }
}

/**
 * The live worker uploaded a session's recording to its video's `raw/` key
 * (the video is queued for transcoding), or gave up on it (the video fails).
 * Only a draft moves, so a repeated report changes nothing.
 *
 * The session must still exist and the video be its recording. A session
 * deleted with its stream meanwhile takes the recording with it: the draft is
 * discarded here (if the stream's deletion has not done it yet) and the answer
 * is 404, so the worker deletes what it uploaded and the segments.
 */
export async function reportRecording(
  sessionId: string,
  videoId: string,
  report: RecordingReport,
): Promise<RecordingReportResult> {
  const session = await db.query.liveSessions.findFirst({
    where: eq(liveSessions.id, sessionId),
    columns: { recordingVideoId: true },
  });
  if (!session) {
    if (await discardRecordingVideo(videoId)) {
      console.warn("[live] Recording of deleted session %s discarded with its draft video %s", sessionId, videoId);
    }
    return { ok: false, code: 404, error: "Live session not found" };
  }
  if (session.recordingVideoId !== videoId) {
    return { ok: false, code: 409, error: "The video is not the live session's recording" };
  }
  const video = await db.query.videos.findFirst({ where: eq(videos.id, videoId), columns: { id: true } });
  if (!video) return { ok: false, code: 404, error: "Recording video not found" };

  if (report.outcome === "failed") {
    console.error("[live] Recording of session %s failed in the live worker: %s", sessionId, report.reason);
    return { ok: true, changed: await markRecordingFailed(videoId) };
  }
  const queued = await markQueued(videoId);
  if (queued) console.warn("[live] Recording of session %s uploaded, video %s queued for dispatch", sessionId, videoId);
  return { ok: true, changed: queued };
}

/**
 * Queue again the recordings still waiting as drafts a while after their
 * session ended: the job was lost (Redis was down when the session ended) or
 * failed without its failure reaching the API. Returns how many were queued.
 */
export async function requeueStalledRecordings(now: Date = new Date()): Promise<number> {
  const stalled = await db
    .select({ session: liveSessions })
    .from(liveSessions)
    .innerJoin(videos, eq(videos.id, liveSessions.recordingVideoId))
    .where(
      and(
        isNotNull(liveSessions.endedAt),
        lt(liveSessions.endedAt, new Date(now.getTime() - RECORDING_STALL_MS)),
        eq(videos.status, "draft"),
        isNull(videos.deletedAt),
      ),
    )
    .limit(SWEEP_BATCH);

  let queued = 0;
  for (const { session } of stalled) {
    const data = recordingJobData(session, { withVideo: true });
    if ((await ensureRecordingJob(recordedOn(session), data)) === "queued") queued++;
  }
  return queued;
}

function isDiskReport(value: unknown): value is Pick<RecordingDiskReport, "full"> {
  return typeof value === "object" && value !== null && "full" in value && typeof value.full === "boolean";
}

/**
 * Whether the live worker of an ingest server last reported that server's
 * recordings volume as nearly full. No report (no worker, or it went quiet) is not full: the key expires
 * on its own, and refusing every stream because a report is missing would
 * turn a monitoring gap into an outage.
 */
export async function recordingStorageFull(serverId: string): Promise<boolean> {
  const key = liveRecordingDiskKey(serverId);
  const raw = await redis.get(key);
  if (raw === null) return false;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isDiskReport(parsed) && parsed.full;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.error("[live] Unreadable recording disk report in %s", key, error);
    return false;
  }
}
