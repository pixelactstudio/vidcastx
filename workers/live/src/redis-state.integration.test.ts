import { afterAll, describe, expect, it } from "vitest";

import { LIVE_ENDED_CHANNEL, liveEndedKey, liveOwnerKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { claimStream, releaseStream } from "./ownership";
import { EndAnnouncements, SessionEnd } from "./session-end";

const announcements = new EndAnnouncements(redis.duplicate());

afterAll(async () => {
  await announcements.close();
  redis.disconnect();
});

async function announce(sessionId: string): Promise<void> {
  await redis.set(liveEndedKey(sessionId), "1", "EX", 3600);
  await redis.publish(LIVE_ENDED_CHANNEL, sessionId);
}

async function until(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("stream ownership", () => {
  it("registers the worker's base URL under live:owner:<stream id> with a TTL", async () => {
    await claimStream(redis, "ls_own", "http://live-worker:4200", 30);

    expect(await redis.get("live:owner:ls_own")).toBe("http://live-worker:4200");
    expect(await redis.ttl(liveOwnerKey("ls_own"))).toBeGreaterThan(25);
  });

  it("releases only its own registration", async () => {
    await claimStream(redis, "ls_moved", "http://worker-b:4200", 30);

    expect(await releaseStream(redis, "ls_moved", "http://worker-a:4200")).toBe(false);
    expect(await redis.get(liveOwnerKey("ls_moved"))).toBe("http://worker-b:4200");
    expect(await releaseStream(redis, "ls_moved", "http://worker-b:4200")).toBe(true);
    expect(await redis.exists(liveOwnerKey("ls_moved"))).toBe(0);
  });
});

describe("SessionEnd", () => {
  it("is not over while ingest has said nothing", async () => {
    const end = await SessionEnd.watch(redis, announcements, "lss_quiet");

    expect(await end.hasEnded(true)).toBe(false);
    expect(end.wasAnnounced).toBe(false);
    end.close();
  });

  it("is over once ingest announces it, and tells whoever waits", async () => {
    const end = await SessionEnd.watch(redis, announcements, "lss_announced");
    let told = 0;
    end.onAnnounced(() => {
      told++;
    });

    await announce("lss_announced");
    await until(() => end.wasAnnounced);

    expect(told).toBe(1);
    expect(await end.hasEnded(true)).toBe(true);
    let late = 0;
    end.onAnnounced(() => {
      late++;
    });
    expect(late).toBe(1);
    end.close();
  });

  it("ignores announcements of other sessions and cancelled waiters", async () => {
    const end = await SessionEnd.watch(redis, announcements, "lss_mine");
    let told = 0;
    const cancel = end.onAnnounced(() => {
      told++;
    });
    cancel();

    await redis.publish(LIVE_ENDED_CHANNEL, "lss_other");
    await redis.publish(LIVE_ENDED_CHANNEL, "lss_mine");
    await until(() => end.wasAnnounced);

    expect(told).toBe(0);
    end.close();
  });

  it("counts a key set after the job started even if the message was missed", async () => {
    const end = await SessionEnd.watch(redis, announcements, "lss_key_late");
    await redis.set(liveEndedKey("lss_key_late"), "1");

    expect(await end.hasEnded(true)).toBe(true);
    end.close();
  });

  it("counts a key from before the job only while the job has had no output", async () => {
    await redis.set(liveEndedKey("lss_stale"), "1");
    const end = await SessionEnd.watch(redis, announcements, "lss_stale");

    expect(await end.hasEnded(false)).toBe(true);
    // The encoder came back and the job produced output: the old key no longer means the end.
    expect(await end.hasEnded(true)).toBe(false);
    end.close();
  });
});
