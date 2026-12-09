import { cron } from "@elysiajs/cron";
import { tryCatch } from "@server/utils/try-catch";
import Elysia from "elysia";

import { redis } from "@vidcastx/redis";

import { env } from "../../env";
import { reconcileLiveStreams } from "../../live/ingest-sync";
import { MediaMtxError, mediaMtx } from "../../live/mediamtx";
import { requeueStalledRecordings } from "../../live/recording";
import { liveSettings } from "../../live/settings";
import { UploadService } from "../v1/uploads/service";
import { purgeExpiredTrash } from "../v1/videos/trash";
import { dispatchFairly } from "./dispatcher";
import { reapStaleVideos } from "./reaper";

/** Run `task` only if no other API instance holds the Redis lock `key`. */
async function runExclusive(key: string, ttlSeconds: number, task: () => Promise<void>): Promise<void> {
  const acquired = await redis.set(key, "locked", "EX", ttlSeconds, "NX");
  if (!acquired) return;
  try {
    await task();
  } finally {
    await redis.del(key);
  }
}

/** Purge expired trash once, guarded by a Redis lock so only one API instance runs it. */
async function purgeTrashOnce(): Promise<void> {
  await runExclusive("trash-purge:lock", 600, async () => {
    const purged = await purgeExpiredTrash(new Date());
    if (purged > 0) console.warn(`[Trash] Purged ${String(purged)} expired video(s)`);
  });
}

/** Re-queue (or fail) videos whose worker went away, guarded by a Redis lock. */
async function reapStaleOnce(): Promise<void> {
  await runExclusive("stale-reaper:lock", 60, async () => {
    await reapStaleVideos({
      timeoutMs: env.STALE_JOB_TIMEOUT_MINUTES * 60_000,
      maxRequeues: env.STALE_JOB_MAX_REQUEUES,
    });
  });
}

/** Whether the last reconciliation could not reach MediaMTX: logged once per outage, not every 5 seconds. */
let mediaMtxDown = false;

/** Repair live statuses after lost MediaMTX hooks, guarded by a Redis lock. Does nothing with live off. */
export async function reconcileLiveOnce(): Promise<void> {
  if (!liveSettings.enabled) return;
  await runExclusive("live-reconciler:lock", 30, async () => {
    const [counts, error] = await tryCatch(reconcileLiveStreams(mediaMtx()));
    if (error) {
      if (!(error instanceof MediaMtxError)) throw error;
      if (!mediaMtxDown) console.error("[live] MediaMTX is unreachable; live statuses are not reconciled", error);
      mediaMtxDown = true;
      return;
    }
    if (mediaMtxDown) console.warn("[live] MediaMTX is reachable again");
    mediaMtxDown = false;
    const changed = Object.entries(counts).filter(([outcome]) => outcome !== "unchanged");
    if (changed.length > 0) console.warn("[live] Reconciled live streams", Object.fromEntries(changed));
  });
}

/** Queue again live recordings left as drafts after their session ended, guarded by a Redis lock. */
export async function requeueRecordingsOnce(): Promise<void> {
  if (!liveSettings.enabled) return;
  await runExclusive("live-recording-sweeper:lock", 60, async () => {
    const queued = await requeueStalledRecordings();
    if (queued > 0) console.warn("[live] Queued %s stalled recording(s) again", String(queued));
  });
}

/** Time out direct uploads past their expiry, guarded by a Redis lock. */
async function timeOutUploadsOnce(): Promise<void> {
  await runExclusive("upload-timeout:lock", 120, async () => {
    const timedOut = await UploadService.timeOutExpired(new Date());
    if (timedOut > 0) console.warn(`[Uploads] Timed out ${String(timedOut)} direct upload(s)`);
  });
}

export const dispatcherCronPlugin = new Elysia()
  .use(
    cron({
      name: "fairness-dispatcher",
      pattern: "*/5 * * * * *",
      async run() {
        const [, err] = await tryCatch(dispatchFairly());
        if (err) console.error("[CRON ERROR] Failed to execute dispatcher interval:", err);
      },
    }),
  )
  .use(
    cron({
      name: "trash-purge",
      pattern: "0 17 * * * *", // hourly, off the top of the hour
      async run() {
        const [, err] = await tryCatch(purgeTrashOnce());
        if (err) console.error("[CRON ERROR] Failed to purge expired trash:", err);
      },
    }),
  )
  .use(
    cron({
      name: "stale-job-reaper",
      pattern: "30 * * * * *", // every minute
      async run() {
        const [, err] = await tryCatch(reapStaleOnce());
        if (err) console.error("[CRON ERROR] Failed to reap stale jobs:", err);
      },
    }),
  )
  .use(
    cron({
      name: "live-reconciler",
      pattern: "*/5 * * * * *",
      async run() {
        const [, err] = await tryCatch(reconcileLiveOnce());
        if (err) console.error("[CRON ERROR] Failed to reconcile live streams:", err);
      },
    }),
  )
  .use(
    cron({
      name: "live-recording-sweeper",
      pattern: "50 * * * * *", // every minute
      async run() {
        const [, err] = await tryCatch(requeueRecordingsOnce());
        if (err) console.error("[CRON ERROR] Failed to queue stalled live recordings:", err);
      },
    }),
  )
  .use(
    cron({
      name: "upload-timeout",
      pattern: "45 * * * * *", // every minute
      async run() {
        const [, err] = await tryCatch(timeOutUploadsOnce());
        if (err) console.error("[CRON ERROR] Failed to time out direct uploads:", err);
      },
    }),
  );
