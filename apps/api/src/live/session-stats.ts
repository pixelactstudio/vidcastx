import { z } from "zod";

import { and, eq, inArray, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { redis } from "@vidcastx/redis";

import { tryCatch } from "../utils/try-catch";
import { readLiveStreamHealth } from "./health";
import { livePath } from "./ingest";
import { mediaMtxFor } from "./mediamtx";
import { ingestServerOf } from "./placement";
import { LIVE_STATUSES } from "./transitions";
import { countLiveViewers } from "./viewers";

/** The bitrate history covers the last 10 minutes: one sample per cron run, every 10 seconds. */
const HISTORY_MS = 10 * 60 * 1000;
const HISTORY_SAMPLES = 60;
const HISTORY_TTL_SECONDS = 3600;

const BitrateSample = z.object({ at: z.iso.datetime(), kbps: z.number() });
export type BitrateSample = z.infer<typeof BitrateSample>;

function historyKey(sessionId: string): string {
  return `live:bitrate:${sessionId}`;
}

function parseSample(raw: string): BitrateSample | null {
  const [value, error] = parseJson(raw);
  const parsed = BitrateSample.safeParse(value);
  if (error || !parsed.success) {
    console.error("[live] Unreadable bitrate sample", error ?? parsed.error);
    return null;
  }
  return parsed.data;
}

function parseJson(raw: string): [unknown, null] | [null, SyntaxError] {
  try {
    const value: unknown = JSON.parse(raw);
    return [value, null];
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return [null, error];
  }
}

/** Keep a sample, once: the worker answers with the same one until its next is ready. */
async function storeSample(sessionId: string, sample: BitrateSample): Promise<void> {
  const key = historyKey(sessionId);
  const newest = await redis.lindex(key, 0);
  if (newest !== null && parseSample(newest)?.at === sample.at) return;
  await redis
    .pipeline()
    .lpush(key, JSON.stringify(sample))
    .ltrim(key, 0, HISTORY_SAMPLES - 1)
    .expire(key, HISTORY_TTL_SECONDS)
    .exec();
}

/** The open session's bitrate over the last 10 minutes, oldest first; empty when it cannot be read. */
export async function readBitrateHistory(liveStreamId: string, now: number = Date.now()): Promise<BitrateSample[]> {
  const session = await db.query.liveSessions.findFirst({
    columns: { id: true },
    where: and(eq(liveSessions.liveStreamId, liveStreamId), isNull(liveSessions.endedAt)),
  });
  if (!session) return [];
  const [rows, error] = await tryCatch(redis.lrange(historyKey(session.id), 0, -1));
  if (error) {
    console.error(`[live] Could not read the bitrate history of ${liveStreamId}`, error);
    return [];
  }
  return rows
    .map((row) => parseSample(row))
    .filter((sample) => sample !== null)
    .filter((sample) => now - Date.parse(sample.at) <= HISTORY_MS)
    .toReversed();
}

/** MediaMTX's count of unreadable frames on the stream's ingest path; null when it cannot say. */
export async function readFramesInError(stream: typeof liveStreams.$inferSelect): Promise<number | null> {
  const [path, error] = await tryCatch(mediaMtxFor(ingestServerOf(stream)).getPath(livePath(stream.id)));
  if (error) {
    console.error(`[live] Could not read the ingest path of ${stream.id}`, error);
    return null;
  }
  return path?.framesInError ?? null;
}

async function sampleSession(
  session: typeof liveSessions.$inferSelect,
  stream: typeof liveStreams.$inferSelect,
): Promise<void> {
  const viewers = await countLiveViewers(stream, session);
  if (viewers !== null) {
    await db
      .update(liveSessions)
      .set({ peakViewers: sql`greatest(coalesce(${liveSessions.peakViewers}, 0), ${viewers}::int)` })
      .where(eq(liveSessions.id, session.id));
  }
  const health = await readLiveStreamHealth(stream.id);
  const kbps = health?.videoBitrateKbps ?? null;
  if (health && kbps !== null) await storeSample(session.id, { at: health.measuredAt, kbps });
}

/** Sample every open session; one that fails is logged and does not stop the others. */
export async function sampleLiveSessions(): Promise<void> {
  const open = await db
    .select({ session: liveSessions, stream: liveStreams })
    .from(liveSessions)
    .innerJoin(liveStreams, eq(liveStreams.id, liveSessions.liveStreamId))
    .where(and(isNull(liveSessions.endedAt), inArray(liveStreams.status, [...LIVE_STATUSES])));
  await Promise.all(
    open.map(async ({ session, stream }) => {
      const [, error] = await tryCatch(sampleSession(session, stream));
      if (error) console.error(`[live] Could not sample session ${session.id}`, error);
    }),
  );
}
