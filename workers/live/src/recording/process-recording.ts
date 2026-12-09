import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import type { Job } from "@vidcastx/queue";
import type { LiveRecordingJobData } from "@vidcastx/queue/types";

import type { LiveApi } from "../api";
import type { SpawnFfmpeg } from "../ffmpeg/process";
import { joinSegments } from "./join";
import { listSegments, sessionSegments, waitUntilWritten } from "./segments";

export interface RecordingDeps {
  api: Pick<LiveApi, "reportRecording">;
  /** Where MediaMTX records (the volume it shares with this worker). */
  recordingsDir: string;
  /** Put the joined file at the video's `raw/` key. */
  upload: (key: string, file: string) => Promise<void>;
  /** Delete an uploaded file nobody keeps (the session was deleted meanwhile). */
  remove: (key: string) => Promise<void>;
  spawn?: SpawnFfmpeg;
  /** How long the segments must go unwritten before they are joined. */
  quietMs?: number;
  /** How long to wait for that before joining anyway. */
  maxSettleMs?: number;
  settlePollMs?: number;
}

/**
 * - `uploaded`: the recording is in `raw/` and the API queued its video.
 * - `discarded`: the session's recording does not become a video; its segments were deleted.
 * - `empty`: nothing was recorded; the API failed the video.
 * - `gone`: the API no longer expects the recording (its stream was deleted meanwhile); the uploaded file
 *   and the segments were deleted.
 */
export type RecordingOutcome = "uploaded" | "discarded" | "empty" | "gone";

const DEFAULT_QUIET_MS = 5000;
const DEFAULT_MAX_SETTLE_MS = 120_000;

/** Where joined recordings wait for their upload: on the recordings volume, next to MediaMTX's `live/`. */
export function joinedDir(recordingsDir: string): string {
  return path.join(recordingsDir, "joined");
}

async function deleteFiles(files: readonly string[]): Promise<void> {
  await Promise.all(files.map(async (file) => rm(file, { force: true })));
}

/**
 * Turn one ended session's recording into its video's source file: find the
 * segments MediaMTX recorded while the session was open (across reconnects
 * inside the window), wait until MediaMTX is done writing them, join them
 * without re-encoding, upload the file and report it. The segments are
 * deleted only once the API has the recording, so a failed attempt can be
 * retried from them.
 */
export async function processRecording(data: LiveRecordingJobData, deps: RecordingDeps): Promise<RecordingOutcome> {
  const tag = `[live recording ${data.streamId}/${data.sessionId}]`;
  const segments = sessionSegments(
    await listSegments(deps.recordingsDir, data.streamId),
    new Date(data.startedAt),
    new Date(data.endedAt),
  );
  const files = segments.map((segment) => segment.file);

  if (data.videoId === null || data.uploadKey === null) {
    await deleteFiles(files);
    console.log("%s not kept as a video; deleted %s segment(s)", tag, String(files.length));
    return "discarded";
  }
  if (files.length === 0) {
    console.error("%s no recorded segments found", tag);
    await deps.api.reportRecording(data.sessionId, data.videoId, {
      outcome: "failed",
      reason: "No recorded segments found",
    });
    return "empty";
  }

  const settled = await waitUntilWritten(files, {
    quietMs: deps.quietMs ?? DEFAULT_QUIET_MS,
    maxWaitMs: deps.maxSettleMs ?? DEFAULT_MAX_SETTLE_MS,
    pollMs: deps.settlePollMs,
  });
  if (!settled) console.warn("%s segments still being written; joining what is there", tag);

  await mkdir(joinedDir(deps.recordingsDir), { recursive: true });
  const output = path.join(joinedDir(deps.recordingsDir), `${data.sessionId}.mp4`);
  try {
    await joinSegments(files, output, { spawn: deps.spawn });
    await deps.upload(data.uploadKey, output);
  } finally {
    await rm(output, { force: true });
  }

  const reported = await deps.api.reportRecording(data.sessionId, data.videoId, { outcome: "uploaded" });
  // The recording went with its deleted session: the API discarded the video, so nothing keeps the file.
  if (reported === "gone") await deps.remove(data.uploadKey);
  await deleteFiles(files);
  console.log("%s joined %s segment(s) into %s (%s)", tag, String(files.length), data.uploadKey, reported);
  return reported === "gone" ? "gone" : "uploaded";
}

/** The BullMQ processor of the `live-recording` queue. */
export function createRecordingProcessor(
  deps: RecordingDeps,
): (job: Job<LiveRecordingJobData>) => Promise<RecordingOutcome> {
  return (job) => processRecording(job.data, deps);
}

/**
 * A recording job failed. Once it has no attempts left, tell the API, which
 * fails the video; the segments stay on disk (MediaMTX deletes them after
 * `recordDeleteAfter`) so an operator can still look at them.
 */
export async function reportIfOutOfAttempts(
  job: Pick<Job<LiveRecordingJobData>, "data" | "attemptsMade" | "opts"> | undefined,
  error: Error,
  api: Pick<LiveApi, "reportRecording">,
): Promise<boolean> {
  if (!job || job.data.videoId === null) return false;
  if (job.attemptsMade < (job.opts.attempts ?? 1)) return false;
  await api.reportRecording(job.data.sessionId, job.data.videoId, { outcome: "failed", reason: error.message });
  return true;
}
