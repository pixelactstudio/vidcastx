import { runExclusive } from "@server/lib/redis-lock";
import { beforeEach, describe, expect, it } from "vitest";

import { redis } from "@vidcastx/redis";

const KEY = "test-lock";

function noop(): void {
  // replaced by the promise's resolver below
}

function deferred() {
  let resolve: () => void = noop;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(async () => {
  await redis.del(KEY);
});

describe("runExclusive (OPS-08)", () => {
  it("skips the task while another instance holds the lock", async () => {
    await redis.set(KEY, "someone-else", "EX", 10);
    let ran = false;

    const result = await runExclusive(KEY, 10, () => {
      ran = true;
      return Promise.resolve();
    });

    expect(result).toBe(false);
    expect(ran).toBe(false);
    expect(await redis.get(KEY)).toBe("someone-else");
  });

  it("gives its own lock back when the task ends", async () => {
    expect(await runExclusive(KEY, 10, () => Promise.resolve())).toBe(true);
    expect(await redis.exists(KEY)).toBe(0);
  });

  it("never deletes a lock another instance took after its own expired", async () => {
    const release = deferred();
    const run = runExclusive(KEY, 10, () => release.promise, { renewEveryMs: 60_000 });
    await expect.poll(() => redis.exists(KEY)).toBe(1);
    // The first pass outlived its TTL, and a second instance took the lock.
    await redis.set(KEY, "second-instance", "EX", 10);

    release.resolve();
    await run;

    expect(await redis.get(KEY)).toBe("second-instance");
  });

  it("keeps the lock while a long task runs", async () => {
    const release = deferred();
    const run = runExclusive(KEY, 1, () => release.promise, { renewEveryMs: 200 });

    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(await redis.exists(KEY)).toBe(1);

    release.resolve();
    await run;
    expect(await redis.exists(KEY)).toBe(0);
  });
});
