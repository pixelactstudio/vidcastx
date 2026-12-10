import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { STALE_OUTPUT_MS, sweepStaleOutput } from "./output-sweeper";

let root = "";

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "live-sweep-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A connection's folder, `<root>/<stream>/<connection>`, last written `ageMs` ago; its stream folder is old. */
async function folder(stream: string, connection: string, ageMs: number, now: number): Promise<void> {
  const dir = path.join(root, stream, connection);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "index.m3u8"), "#EXTM3U\n");
  const time = new Date(now - ageMs);
  await utimes(dir, time, time);
  const old = new Date(now - 2 * STALE_OUTPUT_MS);
  await utimes(path.join(root, stream), old, old);
}

describe("sweepStaleOutput (LIVE-11)", () => {
  it("deletes the connection folders nothing wrote to for 10 minutes, and keeps the running sessions'", async () => {
    const now = Date.now();
    await folder("ls_gone", "ses_a:1", STALE_OUTPUT_MS + 60_000, now);
    await folder("ls_live", "ses_b:1", STALE_OUTPUT_MS + 60_000, now);
    await folder("ls_live", "ses_b:2", 5_000, now);

    expect((await sweepStaleOutput(root, STALE_OUTPUT_MS, now)).toSorted()).toEqual([
      "ls_gone/ses_a:1",
      "ls_live/ses_b:1",
    ]);
    // The stream with a running connection keeps its folder, however old the stream folder is.
    expect(await readdir(root)).toEqual(["ls_live"]);
    expect(await readdir(path.join(root, "ls_live"))).toEqual(["ses_b:2"]);
  });

  it("does nothing when the folder does not exist yet", async () => {
    expect(await sweepStaleOutput(path.join(root, "missing"))).toEqual([]);
  });
});
