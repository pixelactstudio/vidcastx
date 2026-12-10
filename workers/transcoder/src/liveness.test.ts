import { appendFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Liveness } from "./liveness";

let directory = "";

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "liveness-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("Liveness (TX-02)", () => {
  it("counts as moved on the first check, then only after a tick", async () => {
    const liveness = new Liveness();
    expect(await liveness.moved()).toBe(true);
    expect(await liveness.moved()).toBe(false);
    liveness.tick();
    expect(await liveness.moved()).toBe(true);
    expect(await liveness.moved()).toBe(false);
  });

  it("counts a growing download as movement, and a stuck one as none", async () => {
    const file = path.join(directory, "input");
    const liveness = new Liveness();
    await liveness.moved();
    liveness.watch(file);

    // Not created yet: the first look records its size (0) as a change.
    expect(await liveness.moved()).toBe(true);
    expect(await liveness.moved()).toBe(false);
    await appendFile(file, "bytes");
    expect(await liveness.moved()).toBe(true);
    expect(await liveness.moved()).toBe(false);

    liveness.watch(undefined);
    await appendFile(file, "more");
    expect(await liveness.moved()).toBe(false);
  });
});
