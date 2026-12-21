import { cron } from "@elysiajs/cron";
import { tryCatch } from "@server/utils/try-catch";
import Elysia from "elysia";

import { maintainSearchIndex } from "../../ai/maintenance";
import { flushAnalytics } from "../../analytics/flush";
import { env } from "../../env";
import { purgeExpiredExports, runQueuedExports } from "../../exports/service";
import { isReadOnly } from "../../lib/maintenance";
import { runExclusive } from "../../lib/redis-lock";
import { emitLiveStreamEvent } from "../../live/events";
import { reconcileLiveStreams } from "../../live/ingest-sync";
import { sampleLiveSessions } from "../../live/session-stats";
import { MediaMtxError } from "../../live/mediamtx";
import { replaceStrandedStreams } from "../../live/placement";
import { requeueStalledRecordings } from "../../live/recording";
import { liveSettings } from "../../live/settings";
import { sendWeeklySummaries } from "../../notifications/weekly-summary";
import { measureStorage } from "../../usage/meter";
import { relayPendingDeliveries } from "../../webhooks/emit";
import { sealPlainSecrets } from "../../webhooks/secret-store";
import { applyVideoRetention } from "../v1/retention/service";
import { UploadService } from "../v1/uploads/service";
import { publishScheduledVideos } from "../v1/videos/publishing";
import { deleteExpiredSources } from "../v1/videos/source-retention";
import { purgeAbandonedDrafts, purgeExpiredTrash } from "../v1/videos/trash";
import { purgeDeletedOrganizations, purgeDeletedUsers } from "./account-purge";
import { dispatchFairly } from "./dispatcher";
import { reapStaleVideos } from "./reaper";
import { applyRetention } from "./retention";

/** Purge expired trash once, guarded by a Redis lock so only one API instance runs it. */
async function purgeTrashOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("trash-purge:lock", 600, async () => {
    const purged = await purgeExpiredTrash(new Date());
    if (purged > 0) console.warn(`[Trash] Purged ${String(purged)} expired video(s)`);
  });
}

/**
 * Erase organizations and accounts whose 30-day grace period is over,
 * guarded by a Redis lock so only one API instance runs it.
 */
export async function purgeDeletedAccountsOnce(): Promise<void> {
  await runExclusive("account-purge:lock", 600, async () => {
    const now = new Date();
    const organizations = await purgeDeletedOrganizations(now);
    const users = await purgeDeletedUsers(now);
    if (organizations + users > 0) {
      console.warn(`[Purge] Erased ${String(organizations)} organization(s) and ${String(users)} account(s)`);
    }
  });
}

/** Make public the videos whose scheduled time has come (MKT-19), guarded by a Redis lock. */
export async function publishScheduledOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("scheduled-publish:lock", 60, async () => {
    const published = await publishScheduledVideos(new Date());
    if (published > 0) console.warn(`[Publish] Published ${String(published)} scheduled video(s)`);
  });
}

/** Re-queue (or fail) videos whose worker went away, guarded by a Redis lock. */
async function reapStaleOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("stale-reaper:lock", 60, async () => {
    await reapStaleVideos({
      timeoutMs: env.STALE_JOB_TIMEOUT_MINUTES * 60_000,
      maxRequeues: env.STALE_JOB_MAX_REQUEUES,
    });
  });
}

/** Ingest servers the last reconciliation could not reach: logged once per outage, not every 5 seconds. */
const unreachableServers = new Set<string>();

function noteReachability(unreachable: readonly string[]): void {
  for (const id of unreachable) {
    if (!unreachableServers.has(id)) console.error("[live] Ingest server %s (MediaMTX) is unreachable", id);
  }
  for (const id of unreachableServers) {
    if (!unreachable.includes(id)) console.warn("[live] Ingest server %s (MediaMTX) is reachable again", id);
  }
  unreachableServers.clear();
  for (const id of unreachable) unreachableServers.add(id);
}

/**
 * Repair live statuses after lost MediaMTX hooks, and place streams that have
 * no usable ingest server, guarded by a Redis lock. Does nothing with live off.
 */
export async function reconcileLiveOnce(): Promise<void> {
  if (!liveSettings.enabled) return;
  await runExclusive("live-reconciler:lock", 30, async () => {
    const servers = liveSettings.ingestServers;
    const [report, error] = await tryCatch(reconcileLiveStreams(servers));
    if (error) {
      if (!(error instanceof MediaMtxError)) throw error;
      if (unreachableServers.size < servers.length) {
        console.error("[live] No ingest server (MediaMTX) is reachable; live statuses are not reconciled", error);
      }
      noteReachability(servers.map((server) => server.id));
    } else {
      noteReachability(report.unreachable);
      const changed = Object.entries(report.counts).filter(([outcome]) => outcome !== "unchanged");
      if (changed.length > 0) console.warn("[live] Reconciled live streams", Object.fromEntries(changed));
    }
    const { placed, moved } = await replaceStrandedStreams(servers);
    if (placed > 0) console.warn(`[live] Placed ${String(placed)} live stream(s) on an ingest server`);
    // Their encoders now need the new server's addresses (LIVE-10).
    for (const liveStreamId of moved) await emitLiveStreamEvent("live_stream.updated", liveStreamId);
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

/** Delete drafts whose upload was abandoned, with their open multipart sessions, guarded by a Redis lock. */
async function purgeDraftsOnce(): Promise<void> {
  await runExclusive("draft-purge:lock", 600, async () => {
    const cutoff = new Date(Date.now() - env.DRAFT_RETENTION_HOURS * 60 * 60_000);
    const purged = await purgeAbandonedDrafts(cutoff);
    if (purged > 0) console.warn(`[Drafts] Deleted ${String(purged)} abandoned draft(s)`);
  });
}

/** Time out direct uploads past their expiry, guarded by a Redis lock. */
async function timeOutUploadsOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("upload-timeout:lock", 120, async () => {
    const timedOut = await UploadService.timeOutExpired(new Date());
    if (timedOut > 0) console.warn(`[Uploads] Timed out ${String(timedOut)} direct upload(s)`);
  });
}

/** Delete the source files of ready videos past their source retention (CFGM-13), guarded by a Redis lock. */
async function deleteExpiredSourcesOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("source-retention:lock", 600, async () => {
    const deleted = await deleteExpiredSources(new Date());
    if (deleted > 0) console.warn(`[SourceRetention] Deleted ${String(deleted)} source file(s)`);
  });
}

/** Delete rows past their retention window (DATA-17), guarded by a Redis lock. */
async function applyRetentionOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("retention:lock", 600, async () => {
    const report = await applyRetention(new Date());
    const pruned = Object.entries(report).filter(([, rows]) => rows > 0);
    if (pruned.length > 0) console.warn("[Retention] Pruned", Object.fromEntries(pruned));
    const trashed = await applyVideoRetention(new Date());
    if (trashed > 0) console.warn(`[Retention] Moved ${String(trashed)} video(s) past their retention to the trash`);
    const exports = await purgeExpiredExports(new Date());
    if (exports > 0) console.warn(`[Exports] Deleted ${String(exports)} expired export(s)`);
  });
}

/** Write the data exports people asked for (DATA-08, MKT-18), guarded by a Redis lock. */
async function runExportsOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("exports:lock", 600, async () => {
    const ran = await runQueuedExports();
    if (ran > 0) console.warn(`[Exports] Wrote ${String(ran)} export(s)`);
  });
}

/** Add the buffered views and watch time to the daily analytics (MKT-01), guarded by a Redis lock. */
async function flushAnalyticsOnce(): Promise<void> {
  // Read-only: the counters wait in Redis until writes are allowed again.
  if (isReadOnly()) return;
  await runExclusive("analytics:lock", 60, async () => {
    await flushAnalytics();
  });
}

/** Measure each organization's storage for its usage (MKT-20), guarded by a Redis lock. */
async function measureStorageOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("usage-storage:lock", 1800, async () => {
    await measureStorage();
  });
}

/** Peak viewers and bitrate history of the open sessions, guarded by a Redis lock. Does nothing with live off. */
export async function sampleLiveOnce(): Promise<void> {
  if (!liveSettings.enabled) return;
  await runExclusive("live-stats:lock", 30, sampleLiveSessions);
}

/**
 * Queue webhook deliveries recorded but never queued (AI-09), encrypt
 * signing secrets stored before DATA_ENCRYPTION_KEY was set (DATA-11), and
 * catch the search index up (AI-01, AI-16), guarded by a Redis lock.
 */
async function maintainOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("maintenance:lock", 120, async () => {
    const relayed = await relayPendingDeliveries();
    if (relayed > 0) console.warn(`[webhooks] Queued ${String(relayed)} stranded delivery(ies)`);
    const sealed = await sealPlainSecrets();
    if (sealed > 0) console.warn(`[webhooks] Encrypted ${String(sealed)} signing secret(s)`);
    const index = await maintainSearchIndex();
    if (index.backfilled + index.reindexQueued > 0) console.warn("[ai] Search index maintenance", index);
  });
}

/** Email last week's summary to the people who asked for it, guarded by a Redis lock. */
async function sendWeeklySummariesOnce(): Promise<void> {
  if (isReadOnly()) return;
  await runExclusive("weekly-summary:lock", 600, async () => {
    const sent = await sendWeeklySummaries(new Date());
    if (sent > 0) console.warn(`[notifications] Queued ${String(sent)} weekly summary email(s)`);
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
      name: "draft-purge",
      pattern: "0 37 * * * *", // hourly, away from the trash purge
      async run() {
        const [, err] = await tryCatch(purgeDraftsOnce());
        if (err) console.error("[CRON ERROR] Failed to delete abandoned drafts:", err);
      },
    }),
  )
  .use(
    cron({
      name: "account-purge",
      pattern: "0 47 * * * *", // hourly, away from the trash purge
      async run() {
        const [, err] = await tryCatch(purgeDeletedAccountsOnce());
        if (err) console.error("[CRON ERROR] Failed to purge deleted accounts:", err);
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
      name: "live-stats",
      pattern: "*/10 * * * * *",
      async run() {
        const [, err] = await tryCatch(sampleLiveOnce());
        if (err) console.error("[CRON ERROR] Failed to sample the live sessions:", err);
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
      name: "retention",
      pattern: "0 41 * * * *", // hourly
      async run() {
        const [, err] = await tryCatch(applyRetentionOnce());
        if (err) console.error("[CRON ERROR] Failed to apply retention:", err);
      },
    }),
  )
  .use(
    cron({
      name: "source-retention",
      pattern: "0 53 * * * *", // hourly, away from the other purges
      async run() {
        const [, err] = await tryCatch(deleteExpiredSourcesOnce());
        if (err) console.error("[CRON ERROR] Failed to delete expired source files:", err);
      },
    }),
  )
  .use(
    cron({
      name: "maintenance",
      pattern: "20 * * * * *", // every minute
      async run() {
        const [, err] = await tryCatch(maintainOnce());
        if (err) console.error("[CRON ERROR] Failed to run maintenance:", err);
      },
    }),
  )
  .use(
    cron({
      name: "data-exports",
      pattern: "*/15 * * * * *",
      async run() {
        const [, err] = await tryCatch(runExportsOnce());
        if (err) console.error("[CRON ERROR] Failed to write data exports:", err);
      },
    }),
  )
  .use(
    cron({
      name: "analytics-flush",
      pattern: "*/10 * * * * *",
      async run() {
        const [, err] = await tryCatch(flushAnalyticsOnce());
        if (err) console.error("[CRON ERROR] Failed to write the viewer analytics:", err);
      },
    }),
  )
  .use(
    cron({
      name: "usage-storage",
      pattern: "0 53 * * * *", // hourly: it lists the whole bucket
      async run() {
        const [, err] = await tryCatch(measureStorageOnce());
        if (err) console.error("[CRON ERROR] Failed to measure storage:", err);
      },
    }),
  )
  .use(
    cron({
      name: "scheduled-publish",
      pattern: "10 * * * * *", // every minute
      async run() {
        const [, err] = await tryCatch(publishScheduledOnce());
        if (err) console.error("[CRON ERROR] Failed to publish scheduled videos:", err);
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
  )
  .use(
    cron({
      name: "weekly-summary",
      // Hourly: the first pass of a week sends it, and a later one catches up after downtime.
      pattern: "0 27 * * * *",
      async run() {
        const [, err] = await tryCatch(sendWeeklySummariesOnce());
        if (err) console.error("[CRON ERROR] Failed to send the weekly summaries:", err);
      },
    }),
  );
