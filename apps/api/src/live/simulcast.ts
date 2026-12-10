import type { SimulcastTargetStatus } from "@vidcastx/database/schema/live-stream-schema";

import { and, asc, eq, ne, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams, simulcastTargets } from "@vidcastx/database/schema/live-stream-schema";
import { generateId } from "@vidcastx/database/utils/id";

import { presentSimulcastTarget } from "./presenter";
import { resolveOrgLimits } from "../modules/v1/organization-limits/service";
import { liveSettings } from "./settings";
import { decryptStreamKeyWithAny, encryptStreamKey, StreamKeyDecryptionError, streamKeyHint } from "./simulcast-crypto";
import { emitSimulcastTargetEvent, SIMULCAST_STATUS_EVENTS } from "./simulcast-events";
import { checkSimulcastUrl, publishUrlOf } from "./simulcast-url";

type SimulcastTarget = typeof simulcastTargets.$inferSelect;
type LiveStream = typeof liveStreams.$inferSelect;

/** Longest `lastError` kept: one line of FFmpeg's last words is plenty. */
const MAX_ERROR_LENGTH = 500;

export interface CreateSimulcastTarget {
  name: string;
  url: string;
  streamKey: string;
  enabled?: boolean;
}

export type UpdateSimulcastTarget = Partial<CreateSimulcastTarget>;

const NOT_CONFIGURED = {
  ok: false,
  code: 503,
  error: "Simulcast is not configured on this server (SIMULCAST_ENCRYPTION_KEY is not set)",
} as const;

/** A target the live worker forwards to: its ID, the full publish URL, and the key alone so the worker can scrub it from logs. */
export interface WorkerSimulcastTarget {
  id: string;
  publishUrl: string;
  streamKey: string;
  /** Changes when someone asks to reconnect: the worker restarts the target's forwarder (KNOWN-05). */
  reconnects: number;
}

export type WorkerTargetsResult =
  | { ok: true; ended: boolean; targets: WorkerSimulcastTarget[] }
  | { ok: false; code: 404; error: string };

export type TargetReportResult = { ok: true; changed: boolean } | { ok: false; code: 404 | 409; error: string };

function encryptionKey(): Buffer | null {
  return liveSettings.simulcastEncryptionKey;
}

async function checkUrl(url: string) {
  return checkSimulcastUrl(url, { allowPrivate: liveSettings.simulcastAllowPrivateUrls });
}

/**
 * Set a target's status (and its last error), and send the status webhook
 * when the status changed. Returns whether it changed.
 */
async function setStatus(target: SimulcastTarget, status: SimulcastTargetStatus, error: string | null) {
  const lastError = status === "retrying" || status === "failed" ? (error?.slice(0, MAX_ERROR_LENGTH) ?? null) : null;
  const changed = target.status !== status;
  if (!changed && target.lastError === lastError) return false;
  const [updated] = await db
    .update(simulcastTargets)
    .set({ status, lastError, ...(changed ? { statusChangedAt: new Date() } : {}) })
    .where(eq(simulcastTargets.id, target.id))
    .returning();
  if (changed && updated) await emitSimulcastTargetEvent(SIMULCAST_STATUS_EVENTS[status], updated);
  return changed;
}

/** Store a key an earlier encryption key opened under the current one (LIVE-28). A failure is logged. */
async function reencrypt(target: SimulcastTarget, streamKey: string, key: Buffer): Promise<void> {
  try {
    await db
      .update(simulcastTargets)
      .set({ streamKeyEncrypted: encryptStreamKey(streamKey, key, target.id) })
      .where(eq(simulcastTargets.id, target.id));
  } catch (error) {
    console.error("[simulcast] Could not encrypt the stream key of %s with the current key", target.id, error);
  }
}

/** Decrypt a target's key and re-check its server; a target that fails either is marked `failed`. */
async function workerTarget(target: SimulcastTarget, key: Buffer): Promise<WorkerSimulcastTarget | null> {
  let streamKey: string;
  try {
    const opened = decryptStreamKeyWithAny(
      target.streamKeyEncrypted,
      [key, ...liveSettings.simulcastPreviousKeys],
      target.id,
    );
    streamKey = opened.streamKey;
    if (opened.keyIndex > 0) await reencrypt(target, streamKey, key);
  } catch (error) {
    if (!(error instanceof StreamKeyDecryptionError)) throw error;
    console.error("[simulcast] Could not decrypt the stream key of %s", target.id, error);
    await setStatus(target, "failed", "The stored stream key could not be decrypted; enter it again");
    return null;
  }
  const url = await checkUrl(target.url);
  if (!url.ok) {
    await setStatus(target, "failed", url.error);
    return null;
  }
  return { id: target.id, publishUrl: publishUrlOf(url.url, streamKey), streamKey, reconnects: target.reconnects };
}

export const SimulcastService = {
  /** A stream's targets, oldest first. */
  async list(liveStreamId: string): Promise<SimulcastTarget[]> {
    return db.query.simulcastTargets.findMany({
      where: eq(simulcastTargets.liveStreamId, liveStreamId),
      orderBy: [asc(simulcastTargets.createdAt), asc(simulcastTargets.id)],
    });
  },

  /** One of a stream's targets, or null. */
  async get(liveStreamId: string, targetId: string): Promise<SimulcastTarget | null> {
    const target = await db.query.simulcastTargets.findFirst({
      where: and(eq(simulcastTargets.id, targetId), eq(simulcastTargets.liveStreamId, liveStreamId)),
    });
    return target ?? null;
  },

  /**
   * Add a target to a stream: its server is checked, its key encrypted. The
   * count and the insert share a transaction holding the stream's row lock,
   * so two concurrent adds cannot both squeeze under the limit. A stream that
   * is live starts forwarding to it within seconds (the worker polls).
   */
  async create(stream: LiveStream, body: CreateSimulcastTarget) {
    const key = encryptionKey();
    if (!key) return NOT_CONFIGURED;
    const url = await checkUrl(body.url);
    if (!url.ok) return { ok: false as const, code: 400 as const, error: url.error };

    const id = generateId("sct");
    const { maxSimulcastTargets } = await resolveOrgLimits(stream.orgId);
    const target = await db.transaction(async (tx) => {
      await tx.select({ id: liveStreams.id }).from(liveStreams).where(eq(liveStreams.id, stream.id)).for("update");
      const [count] = await tx
        .select({ value: sql<number>`count(*)::int` })
        .from(simulcastTargets)
        .where(eq(simulcastTargets.liveStreamId, stream.id));
      if ((count?.value ?? 0) >= maxSimulcastTargets) return null;
      const [row] = await tx
        .insert(simulcastTargets)
        .values({
          id,
          liveStreamId: stream.id,
          orgId: stream.orgId,
          name: body.name.trim(),
          url: url.url,
          streamKeyEncrypted: encryptStreamKey(body.streamKey, key, id),
          streamKeyHint: streamKeyHint(body.streamKey),
          enabled: body.enabled ?? true,
        })
        .returning();
      if (!row) throw new Error(`Insert of simulcast target ${id} returned no row`);
      return row;
    });
    if (!target) {
      return {
        ok: false as const,
        code: 409 as const,
        error: `This live stream already has the maximum of ${String(maxSimulcastTargets)} simulcast targets`,
      };
    }
    await emitSimulcastTargetEvent("simulcast_target.created", target);
    return { ok: true as const, target: presentSimulcastTarget(target) };
  },

  /**
   * Change a target. Saving a `failed` target, changed or not, is a request
   * to reconnect it (KNOWN-05): back to `idle`, and the worker tries again. A
   * live stream picks the change up within seconds.
   */
  async update(target: SimulcastTarget, patch: UpdateSimulcastTarget) {
    const set: Partial<typeof simulcastTargets.$inferInsert> = {};
    if (patch.name !== undefined) set.name = patch.name.trim();
    if (patch.enabled !== undefined) set.enabled = patch.enabled;
    if (patch.url !== undefined) {
      const url = await checkUrl(patch.url);
      if (!url.ok) return { ok: false as const, code: 400 as const, error: url.error };
      set.url = url.url;
    }
    if (patch.streamKey !== undefined) {
      const key = encryptionKey();
      if (!key) return NOT_CONFIGURED;
      set.streamKeyEncrypted = encryptStreamKey(patch.streamKey, key, target.id);
      set.streamKeyHint = streamKeyHint(patch.streamKey);
    }
    const retry = target.status === "failed";
    if (retry) {
      Object.assign(set, {
        status: "idle",
        lastError: null,
        statusChangedAt: new Date(),
        reconnects: sql`${simulcastTargets.reconnects} + 1`,
      });
    }

    const [updated] =
      Object.keys(set).length === 0
        ? [target]
        : await db.update(simulcastTargets).set(set).where(eq(simulcastTargets.id, target.id)).returning();
    if (!updated) throw new Error(`Update of simulcast target ${target.id} returned no row`);
    await emitSimulcastTargetEvent("simulcast_target.updated", updated);
    if (retry) await emitSimulcastTargetEvent("simulcast_target.idle", updated);
    return { ok: true as const, target: presentSimulcastTarget(updated) };
  },

  /**
   * Reconnect a target now, whatever its status (KNOWN-05): it goes back to
   * `idle` and the live worker restarts its forwarder within seconds, with a
   * fresh retry budget. Sends `simulcast_target.idle` when the status changed.
   */
  async reconnect(target: SimulcastTarget) {
    const [updated] = await db
      .update(simulcastTargets)
      .set({
        status: "idle",
        lastError: null,
        reconnects: sql`${simulcastTargets.reconnects} + 1`,
        ...(target.status === "idle" ? {} : { statusChangedAt: new Date() }),
      })
      .where(eq(simulcastTargets.id, target.id))
      .returning();
    if (!updated) throw new Error(`Reconnect of simulcast target ${target.id} returned no row`);
    if (target.status !== "idle") await emitSimulcastTargetEvent("simulcast_target.idle", updated);
    return presentSimulcastTarget(updated);
  },

  /** Remove a target; a live stream stops forwarding to it within seconds. */
  async delete(target: SimulcastTarget): Promise<void> {
    const [deleted] = await db.delete(simulcastTargets).where(eq(simulcastTargets.id, target.id)).returning();
    if (deleted) await emitSimulcastTargetEvent("simulcast_target.deleted", deleted);
  },

  /**
   * What the live worker forwards a session to: the enabled targets of its
   * stream, with their keys in clear. `ended` tells the worker to stop
   * forwarding (the session is over). Targets whose key cannot be decrypted,
   * or whose server now resolves to a private address, are marked `failed`
   * and left out.
   */
  async targetsForSession(sessionId: string): Promise<WorkerTargetsResult> {
    const session = await db.query.liveSessions.findFirst({ where: eq(liveSessions.id, sessionId) });
    if (!session) return { ok: false, code: 404, error: "Live session not found" };
    if (session.endedAt) return { ok: true, ended: true, targets: [] };

    const key = encryptionKey();
    const rows = await db.query.simulcastTargets.findMany({
      where: and(eq(simulcastTargets.liveStreamId, session.liveStreamId), eq(simulcastTargets.enabled, true)),
      orderBy: [asc(simulcastTargets.createdAt), asc(simulcastTargets.id)],
    });
    if (!key) {
      if (rows.length > 0)
        console.error("[simulcast] SIMULCAST_ENCRYPTION_KEY is not set: no target can be forwarded to");
      return { ok: true, ended: false, targets: [] };
    }
    const targets = await Promise.all(rows.map(async (row) => workerTarget(row, key)));
    return { ok: true, ended: false, targets: targets.filter((target) => target !== null) };
  },

  /**
   * The live worker's report on one target of a session. Reports for a
   * session that has ended are refused (409), except `idle`, so a late
   * report cannot bring a stopped target back to life.
   */
  async reportTargetStatus(
    sessionId: string,
    targetId: string,
    status: SimulcastTargetStatus,
    error: string | null,
  ): Promise<TargetReportResult> {
    const session = await db.query.liveSessions.findFirst({ where: eq(liveSessions.id, sessionId) });
    if (!session) return { ok: false, code: 404, error: "Live session not found" };
    const target = await SimulcastService.get(session.liveStreamId, targetId);
    if (!target) return { ok: false, code: 404, error: "Simulcast target not found" };
    if (session.endedAt && status !== "idle") return { ok: false, code: 409, error: "The live session has ended" };
    return { ok: true, changed: await setStatus(target, status, error) };
  },

  /**
   * A session of the stream ended: every target that is not idle goes back
   * to `idle`, whatever the worker last said (it may have died). A `failed`
   * target keeps its last error until the next session.
   */
  async resetAfterSession(liveStreamId: string): Promise<void> {
    const rows = await db
      .update(simulcastTargets)
      .set({ status: "idle", statusChangedAt: new Date() })
      .where(and(eq(simulcastTargets.liveStreamId, liveStreamId), ne(simulcastTargets.status, "idle")))
      .returning();
    for (const row of rows) await emitSimulcastTargetEvent("simulcast_target.idle", row);
  },
};
