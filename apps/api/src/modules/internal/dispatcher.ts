import type { TranscodeJobData } from "@vidcastx/queue/types";
import { env } from "@server/env";
import { isReadOnly } from "@server/lib/maintenance";
import { runExclusive } from "@server/lib/redis-lock";
import { transcodeJobMedia } from "@server/modules/v1/media/options";
import { instanceLimitSettings } from "@server/modules/v1/organization-limits/service";
import { failVideo } from "@server/modules/v1/videos/events";
import { organizationsOverEncodingQuota } from "@server/usage/quota";
import { tryCatch } from "@server/utils/try-catch";
import { resolveWatermark } from "@server/watermark/service";

import { and, count, eq, inArray, isNotNull, isNull, lte, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationLimits } from "@vidcastx/database/schema/organization-limits-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { transcodeQueue } from "@vidcastx/queue";
import { transcodeJobId } from "@vidcastx/queue/types";

const DISPATCHER_LOCK = "dispatcher:lock";

/** Puts one transcode job on the queue. Injected so the dispatch rules can be tested without BullMQ. */
export type EnqueueTranscode = (job: TranscodeJobData, jobId: string) => Promise<unknown>;

/**
 * A fixed job id per dispatch round: BullMQ ignores a second add of the same id, so a video never runs twice.
 * Attempts and backoff come from TRANSCODE_MAX_ATTEMPTS and TRANSCODE_RETRY_BASE_SECONDS: a retry waits
 * long enough (30 s, then 60 s… by default) to ride out a storage or API restart.
 */
const enqueueOnBullMq: EnqueueTranscode = (job, jobId) =>
  transcodeQueue.add("process-video", job, {
    jobId,
    attempts: env.TRANSCODE_MAX_ATTEMPTS,
    backoff: { type: "exponential", delay: env.TRANSCODE_RETRY_BASE_SECONDS * 1000 },
  });

/**
 * Fairness rule: each organization may have `maxPerOrg` transcodes active
 * (dispatched or processing) at once: one number for all, or each
 * organization's own (its `maxConcurrentTranscodes` limit). Organizations fill their free slots in
 * turns: every organization's oldest queued video goes first, then every
 * organization's second oldest, and so on. Inside a turn the oldest video goes
 * first, so one organization with a long line cannot starve the others.
 */
export function planDispatch<T extends { orgId: string; createdAt: Date }>(
  queued: readonly T[],
  runningByOrg: ReadonlyMap<string, number>,
  maxPerOrg: number | ((orgId: string) => number),
): T[] {
  const limitOf = typeof maxPerOrg === "number" ? () => maxPerOrg : maxPerOrg;
  const oldestFirst = queued.toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const turnsTaken = new Map<string, number>();
  const picks: { video: T; turn: number }[] = [];
  for (const video of oldestFirst) {
    const turn = turnsTaken.get(video.orgId) ?? 0;
    if ((runningByOrg.get(video.orgId) ?? 0) + turn >= limitOf(video.orgId)) continue;
    turnsTaken.set(video.orgId, turn + 1);
    picks.push({ video, turn });
  }
  // The sort is stable, so videos in the same turn stay oldest first.
  return picks.toSorted((a, b) => a.turn - b.turn).map((pick) => pick.video);
}

/** What dispatching needs of a queued video. */
interface QueuedVideo {
  id: string;
  orgId: string;
  createdAt: Date;
  masterAccessUrl: string | null;
  uploaderId: string | null;
  requeueCount: number;
}

/** Source is unusable: fail it so it cannot sit at the head of its organization's line forever. */
async function failUnprocessable(video: QueuedVideo): Promise<void> {
  console.error(`[Dispatcher] Failing video ${video.id} — missing its source file key`);
  await failVideo(video.id, "Source file is missing", eq(videos.status, "queued"));
}

/** queued → dispatched → BullMQ. A failed enqueue puts the video back so the next tick retries it. */
async function dispatchOne(video: QueuedVideo, enqueue: EnqueueTranscode): Promise<void> {
  const source = video.masterAccessUrl;
  if (!source) return failUnprocessable(video);

  const [claimed] = await db
    .update(videos)
    .set({ status: "dispatched" })
    .where(and(eq(videos.id, video.id), eq(videos.status, "queued")))
    .returning({ id: videos.id });
  if (!claimed) return;

  const [, enqueueError] = await tryCatch(
    (async () => {
      // Read now, so a change to the video's or organization's settings before dispatch applies (MKT-37 too).
      const media = await transcodeJobMedia(video.id);
      const watermark = await resolveWatermark(video.orgId, video.id);
      return enqueue(
        {
          videoId: video.id,
          orgId: video.orgId,
          userId: video.uploaderId,
          s3InputKey: source,
          ...media,
          ...(watermark ? { watermark } : {}),
        },
        transcodeJobId(video.id, video.requeueCount),
      );
    })(),
  );
  if (enqueueError) {
    console.error(`[Dispatcher] Could not queue video ${video.id}, returning it to the queue:`, enqueueError);
    await db
      .update(videos)
      .set({ status: "queued" })
      .where(and(eq(videos.id, video.id), eq(videos.status, "dispatched")));
    return;
  }

  console.warn(`[Dispatcher] Queued video ${video.id} for Org ${video.orgId}`);
}

/** One dispatch pass (no locking). Exported for tests; production goes through `dispatchFairly`. */
export async function dispatchQueuedVideos(
  enqueue: EnqueueTranscode,
  maxPerOrg: number = instanceLimitSettings.maxConcurrentTranscodes,
): Promise<void> {
  // Organizations an instance administrator gave their own limit (CFGM-09); the rest use `maxPerOrg`.
  const overrides = await db
    .select({ orgId: organizationLimits.orgId, max: organizationLimits.maxConcurrentTranscodes })
    .from(organizationLimits)
    .where(isNotNull(organizationLimits.maxConcurrentTranscodes));
  const limitByOrg = new Map(overrides.map((row) => [row.orgId, row.max ?? maxPerOrg]));
  const limitOf = (orgId: string): number => limitByOrg.get(orgId) ?? maxPerOrg;

  const active = await db
    .select({ orgId: videos.orgId, running: count() })
    .from(videos)
    .where(inArray(videos.status, ["dispatched", "processing"]))
    .groupBy(videos.orgId);

  // Only each organization's oldest `maxPerOrg` queued videos can be dispatched this tick: read those, not the
  // whole queue (a bulk import can queue tens of thousands).
  const ranked = db
    .select({
      id: videos.id,
      orgId: videos.orgId,
      createdAt: videos.createdAt,
      masterAccessUrl: videos.masterAccessUrl,
      uploaderId: videos.uploaderId,
      requeueCount: videos.requeueCount,
      place:
        sql<number>`row_number() over (partition by ${videos.orgId} order by ${videos.createdAt}, ${videos.id})`.as(
          "place",
        ),
    })
    .from(videos)
    .where(and(eq(videos.status, "queued"), isNull(videos.deletedAt)))
    .as("ranked");
  const queued: QueuedVideo[] = await db
    .select({
      id: ranked.id,
      orgId: ranked.orgId,
      createdAt: ranked.createdAt,
      masterAccessUrl: ranked.masterAccessUrl,
      uploaderId: ranked.uploaderId,
      requeueCount: ranked.requeueCount,
    })
    .from(ranked)
    .leftJoin(organizationLimits, eq(organizationLimits.orgId, ranked.orgId))
    .where(lte(ranked.place, sql`coalesce(${organizationLimits.maxConcurrentTranscodes}, ${maxPerOrg})`));

  // An organization past its monthly encoding quota (MKT-20) keeps its videos queued until the month ends.
  const overQuota = await organizationsOverEncodingQuota();
  const eligible = overQuota.size === 0 ? queued : queued.filter((video) => !overQuota.has(video.orgId));
  const plan = planDispatch(eligible, new Map(active.map((row) => [row.orgId, row.running])), limitOf);
  if (plan.length === 0) return;

  console.warn(`[Dispatcher] Found ${String(plan.length)} fair jobs to dispatch...`);
  await Promise.all(plan.map((video) => dispatchOne(video, enqueue)));
}

/**
 * Runs every few seconds to safely move videos from the DB into BullMQ,
 * keeping each organization within its active transcodes (MAX_TRANSCODES_PER_ORG, or its own limit).
 * A Redis lock keeps multiple API instances from dispatching at once.
 */
export async function dispatchFairly(): Promise<void> {
  // Read-only maintenance: queued videos wait in Postgres until it ends.
  if (isReadOnly()) return;
  await runExclusive(DISPATCHER_LOCK, 10, async () => {
    const [, error] = await tryCatch(dispatchQueuedVideos(enqueueOnBullMq));
    if (error) console.error("[Dispatcher] Error during fair dispatch routing:", error);
  });
}
