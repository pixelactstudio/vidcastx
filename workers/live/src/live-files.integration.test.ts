import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { startHealthServer } from "@vidcastx/worker-kit/health";

import { LiveFiles } from "./live-files";

let directory = "";
let server: Server | undefined;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "live-files-"));
});

afterEach(async () => {
  const open = server;
  server = undefined;
  if (open)
    await new Promise<void>((resolve) =>
      open.close(() => {
        resolve();
      }),
    );
  await rm(directory, { recursive: true, force: true });
});

async function serve(files: LiveFiles): Promise<string> {
  server = await startHealthServer({ isRunning: () => true }, 0, files.serve);
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${String(port)}`;
}

describe("the live worker's internal file server", () => {
  it("serves a published stream's playlists and segments with their types and caching", async () => {
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    await writeFile(path.join(directory, "lss_1_720p_00001.ts"), Buffer.from([0x47, 0x40]));
    const files = new LiveFiles();
    files.publish("ls_1", "lss_1", directory);
    const base = await serve(files);

    const playlist = await fetch(`${base}/live/ls_1/index.m3u8`);
    expect(playlist.status).toBe(200);
    expect(playlist.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    expect(playlist.headers.get("cache-control")).toBe("no-cache");
    expect(await playlist.text()).toBe("#EXTM3U\n");

    const segment = await fetch(`${base}/live/ls_1/lss_1_720p_00001.ts`);
    expect(segment.status).toBe(200);
    expect(segment.headers.get("content-type")).toBe("video/mp2t");
    expect(segment.headers.get("cache-control")).toContain("immutable");
    expect(new Uint8Array(await segment.arrayBuffer())).toEqual(new Uint8Array([0x47, 0x40]));

    const head = await fetch(`${base}/live/ls_1/index.m3u8`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("content-length")).toBe("8");
  });

  it("answers 404 for an unknown stream, a missing file and anything outside the folder", async () => {
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    const files = new LiveFiles();
    files.publish("ls_1", "lss_1", directory);
    const base = await serve(files);

    expect((await fetch(`${base}/live/ls_2/index.m3u8`)).status).toBe(404);
    expect((await fetch(`${base}/live/ls_1/missing.m3u8`)).status).toBe(404);
    expect((await fetch(`${base}/live/ls_1/..%2F..%2Fetc%2Fpasswd`)).status).toBe(404);
    expect((await fetch(`${base}/live/ls_1/notes.txt`)).status).toBe(404);
    expect((await fetch(`${base}/live/ls_1/index.m3u8`, { method: "DELETE" })).status).toBe(404);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it("stops serving a withdrawn session, but not a newer one that took the stream over", async () => {
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    const files = new LiveFiles();
    files.publish("ls_1", "lss_1", directory);
    files.publish("ls_1", "lss_2", directory);
    const base = await serve(files);

    files.withdraw("ls_1", "lss_1");
    expect(files.sessionOf("ls_1")).toBe("lss_2");
    expect((await fetch(`${base}/live/ls_1/index.m3u8`)).status).toBe(200);

    files.withdraw("ls_1", "lss_2");
    expect(files.sessionOf("ls_1")).toBeUndefined();
    expect((await fetch(`${base}/live/ls_1/index.m3u8`)).status).toBe(404);
  });
});
