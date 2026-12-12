import type { Redis } from "ioredis";

import { LIVE_ENDED_CHANNEL, liveEndedKey } from "@vidcastx/queue/types";

type Listener = () => void;

/**
 * The worker's one subscription to `live:ended`, shared by every session it
 * runs. Needs its own Redis connection: a subscribed connection can do
 * nothing else.
 */
export class EndAnnouncements {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly subscriber: Redis;
  private ready: Promise<void> | undefined;

  constructor(subscriber: Redis) {
    this.subscriber = subscriber;
  }

  /** Subscribe to the channel; resolves once Redis confirmed it. */
  start(): Promise<void> {
    this.ready ??= this.subscribe();
    return this.ready;
  }

  private async subscribe(): Promise<void> {
    this.subscriber.on("message", (channel: string, sessionId: string) => {
      if (channel !== LIVE_ENDED_CHANNEL) return;
      for (const listener of this.listeners.get(sessionId) ?? []) listener();
    });
    await this.subscriber.subscribe(LIVE_ENDED_CHANNEL);
  }

  /** Call `listener` when `sessionId` is announced as ended. Returns the unsubscribe. */
  on(sessionId: string, listener: Listener): () => void {
    const listeners = this.listeners.get(sessionId) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(sessionId, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.listeners.delete(sessionId);
    };
  }

  async close(): Promise<void> {
    this.listeners.clear();
    await this.subscriber.quit();
  }
}

/**
 * Whether a session is over, so an FFmpeg exit is the end of the stream and
 * not a crash.
 *
 * Over when ingest announced it while this job ran, or when the `live:ended`
 * key appeared after the job started. A key that was already there at the
 * start may be stale (the encoder came back within the reconnect window and
 * ingest queued the session again), so it only counts while the job has not
 * produced any output: then the stream really was gone before FFmpeg could
 * read it.
 */
export class SessionEnd {
  private announced = false;
  private readonly waiters = new Set<Listener>();
  private readonly unsubscribe: () => void;
  private readonly redis: Redis;
  private readonly sessionId: string;
  private readonly keyAtStart: boolean;

  private constructor(redis: Redis, sessionId: string, keyAtStart: boolean, announcements: EndAnnouncements) {
    this.redis = redis;
    this.sessionId = sessionId;
    this.keyAtStart = keyAtStart;
    this.unsubscribe = announcements.on(sessionId, () => {
      this.announced = true;
      for (const waiter of this.waiters) waiter();
      this.waiters.clear();
    });
  }

  static async watch(redis: Redis, announcements: EndAnnouncements, sessionId: string): Promise<SessionEnd> {
    await announcements.start();
    const keyAtStart = (await redis.exists(liveEndedKey(sessionId))) === 1;
    return new SessionEnd(redis, sessionId, keyAtStart, announcements);
  }

  /**
   * End this job's session as if ingest had announced it: another run took the stream over (LIVE-23).
   * Not an error: the newer run carries the session on.
   */
  supersede(): void {
    if (this.announced) return;
    this.announced = true;
    for (const waiter of this.waiters) waiter();
    this.waiters.clear();
  }

  /** True once ingest announced the end during this job. */
  get wasAnnounced(): boolean {
    return this.announced;
  }

  /** Call `listener` once the end is announced (right away if it already was). Returns the cancel. */
  onAnnounced(listener: Listener): () => void {
    if (this.announced) {
      listener();
      return () => undefined;
    }
    this.waiters.add(listener);
    return () => {
      this.waiters.delete(listener);
    };
  }

  /** See the class comment. `producedOutput`: this job has had playable output. */
  async hasEnded(producedOutput: boolean): Promise<boolean> {
    if (this.announced) return true;
    const keyNow = (await this.redis.exists(liveEndedKey(this.sessionId))) === 1;
    if (!keyNow) return false;
    return !this.keyAtStart || !producedOutput;
  }

  close(): void {
    this.unsubscribe();
    this.waiters.clear();
  }
}
