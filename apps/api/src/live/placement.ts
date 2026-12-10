import { and, count, inArray, isNull, notInArray, or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { redis } from "@vidcastx/redis";

import type { IngestServer } from "./ingest-servers";
import { chooseIngestServer, serverOfStream } from "./ingest-servers";
import { liveSettings } from "./settings";

/**
 * Which ingest server (MediaMTX) each live stream publishes to.
 *
 * - **Sticky:** a stream is placed once, on create, and keeps its server: its
 *   encoder is set up with that server's address. Ingest refuses a publish on
 *   any other server (`ingest-auth.ts`).
 * - **Least loaded:** a new stream goes to the server with the fewest streams,
 *   ties broken by configuration order (so one server, or equal servers, fill
 *   in order).
 * - **Skips servers that are down:** ones the operator marked `down` in
 *   `LIVE_INGEST_SERVERS`, and ones the reconciliation cron could not reach
 *   on its last pass (`markIngestServerDown`). When every server is down the
 *   stream is still placed (on the least loaded one): it starts working when
 *   its server comes back.
 * - **Moves off removed servers:** a stream whose server left the configuration
 *   or was marked `down` there is placed again by the cron while it is not live.
 */

/** How long a failed reconciliation keeps a server out of placement (the cron passes every 5 s). */
const DOWN_TTL_SECONDS = 30;

function downKey(serverId: string): string {
  return `live:ingest:down:${serverId}`;
}

/** When the server's outage started: kept until it answers again (LIVE-09). */
function downSinceKey(serverId: string): string {
  return `live:ingest:down-since:${serverId}`;
}

/** A day: an outage older than that is long over by the time anyone reads it. */
const DOWN_SINCE_TTL_SECONDS = 24 * 60 * 60;

/** The reconciliation cron could not reach the server's control API. */
export async function markIngestServerDown(serverId: string, now: Date = new Date()): Promise<void> {
  await redis.set(downKey(serverId), "1", "EX", DOWN_TTL_SECONDS);
  await redis.set(downSinceKey(serverId), now.toISOString(), "EX", DOWN_SINCE_TTL_SECONDS, "NX");
}

/** The reconciliation cron reached the server again. */
export async function markIngestServerUp(serverId: string): Promise<void> {
  await redis.del(downKey(serverId), downSinceKey(serverId));
}

/** Since when the cron has failed to reach the server, without one success in between; null when it is up. */
export async function ingestServerDownSince(serverId: string): Promise<Date | null> {
  const since = await redis.get(downSinceKey(serverId));
  if (since === null) return null;
  const parsed = Date.parse(since);
  return Number.isNaN(parsed) ? null : new Date(parsed);
}

/** The servers the cron currently sees as unreachable. */
export async function unreachableIngestServers(servers: readonly IngestServer[]): Promise<Set<string>> {
  if (servers.length === 0) return new Set();
  const flags = await redis.mget(...servers.map((server) => downKey(server.id)));
  return new Set(servers.filter((_, index) => flags[index] !== null).map((server) => server.id));
}

/** The server a stream publishes to (`serverOfStream` over this install's servers). */
export function ingestServerOf(stream: { ingestServerId: string | null }): IngestServer {
  return serverOfStream(stream, liveSettings.ingestServers);
}

/** The configured server with this ID, or null. */
export function findIngestServer(id: string): IngestServer | null {
  return liveSettings.ingestServers.find((server) => server.id === id) ?? null;
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Streams per configured server. */
async function streamCounts(tx: Transaction, servers: readonly IngestServer[]): Promise<Map<string, number>> {
  const rows = await tx
    .select({ serverId: liveStreams.ingestServerId, streams: count() })
    .from(liveStreams)
    .where(
      inArray(
        liveStreams.ingestServerId,
        servers.map((server) => server.id),
      ),
    )
    .groupBy(liveStreams.ingestServerId);
  return new Map(rows.flatMap((row) => (row.serverId === null ? [] : [[row.serverId, row.streams] as const])));
}

/**
 * Choose the server for a new stream, inside the transaction that inserts it.
 * A transaction-wide advisory lock makes concurrent creates count each other.
 */
export async function placeNewStream(
  tx: Transaction,
  servers: readonly IngestServer[] = liveSettings.ingestServers,
): Promise<IngestServer> {
  const unreachable = await unreachableIngestServers(servers);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('live_stream_placement'))`);
  return chooseIngestServer(servers, await streamCounts(tx, servers), unreachable);
}

export interface Replacement {
  /** Streams given a server, placed for the first time or moved. */
  placed: number;
  /**
   * Streams moved off a server they had: their RTMP and SRT addresses changed, so their encoders must
   * be set up again. The caller sends `live_stream.updated` for each (LIVE-10).
   */
  moved: string[];
}

/**
 * Place the streams that are not live and have no usable server: none yet, a
 * server no longer configured, or one the operator marked `down`. Live
 * streams keep theirs until they end.
 */
export async function replaceStrandedStreams(
  servers: readonly IngestServer[] = liveSettings.ingestServers,
): Promise<Replacement> {
  const usable = servers.filter((server) => !server.down).map((server) => server.id);
  const notLive = inArray(liveStreams.status, ["idle", "disabled"]);
  const stranded = usable.length > 0 ? notInArray(liveStreams.ingestServerId, usable) : undefined;
  const unplaced = isNull(liveStreams.ingestServerId);
  const where = and(notLive, stranded === undefined ? unplaced : or(unplaced, stranded));

  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: liveStreams.id, ingestServerId: liveStreams.ingestServerId })
      .from(liveStreams)
      .where(where)
      .for("update", { skipLocked: true });
    if (rows.length === 0) return { placed: 0, moved: [] };
    const unreachable = await unreachableIngestServers(servers);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('live_stream_placement'))`);
    const load = await streamCounts(tx, servers);
    const moves = new Map<string, string[]>();
    for (const row of rows) {
      const server = chooseIngestServer(servers, load, unreachable);
      load.set(server.id, (load.get(server.id) ?? 0) + 1);
      moves.set(server.id, [...(moves.get(server.id) ?? []), row.id]);
    }
    const moved = new Set(rows.filter((row) => row.ingestServerId !== null).map((row) => row.id));
    for (const [serverId, ids] of moves) {
      // A first placement is not a change its owner made: updated_at stays. A move changes the
      // stream's ingest addresses, which callers must hear about.
      const placedOnly = ids.filter((id) => !moved.has(id));
      const movedHere = ids.filter((id) => moved.has(id));
      if (placedOnly.length > 0) {
        await tx
          .update(liveStreams)
          .set({ ingestServerId: serverId, updatedAt: sql`${liveStreams.updatedAt}` })
          .where(and(inArray(liveStreams.id, placedOnly), notLive));
      }
      if (movedHere.length > 0) {
        await tx
          .update(liveStreams)
          .set({ ingestServerId: serverId, updatedAt: new Date() })
          .where(and(inArray(liveStreams.id, movedHere), notLive));
      }
    }
    return { placed: rows.length, moved: [...moved] };
  });
}
