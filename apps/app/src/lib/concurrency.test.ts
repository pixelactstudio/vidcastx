import { describe, expect, it } from "vitest";

import { createLimiter, mapSettled } from "./concurrency";

function deferred() {
  let settle: (() => void) | undefined;
  const promise = new Promise<void>((done) => {
    settle = done;
  });
  return {
    promise,
    resolve: () => {
      settle?.();
    },
  };
}

async function flush() {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
}

describe("createLimiter (WEB-06)", () => {
  it("runs at most the limit at once, the rest in order", async () => {
    const limiter = createLimiter(2);
    const gates = [deferred(), deferred(), deferred()];
    const started: number[] = [];
    const runs = gates.map((gate, index) =>
      limiter.run(async () => {
        started.push(index);
        await gate.promise;
        return index;
      }),
    );
    await flush();
    expect(started).toEqual([0, 1]);
    expect(limiter.pending).toBe(1);
    gates[0]?.resolve();
    await flush();
    expect(started).toEqual([0, 1, 2]);
    gates[1]?.resolve();
    gates[2]?.resolve();
    expect(await Promise.all(runs)).toEqual([0, 1, 2]);
  });

  it("frees the slot when a task fails", async () => {
    const limiter = createLimiter(1);
    const failed = limiter.run(() => Promise.reject(new Error("boom")));
    const next = limiter.run(() => Promise.resolve("ok"));
    await expect(failed).rejects.toThrow("boom");
    await expect(next).resolves.toBe("ok");
  });
});

describe("mapSettled", () => {
  it("settles every item in order without exceeding the limit", async () => {
    let active = 0;
    let peak = 0;
    const results = await mapSettled([1, 2, 3, 4, 5, 6, 7], 3, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active -= 1;
      if (value === 4) throw new Error("four");
      return value * 2;
    });
    expect(peak).toBeLessThanOrEqual(3);
    expect(results.map((result) => (result.status === "fulfilled" ? result.value : "failed"))).toEqual([
      2,
      4,
      6,
      "failed",
      10,
      12,
      14,
    ]);
  });
});
