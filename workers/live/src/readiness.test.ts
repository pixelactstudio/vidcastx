import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { mediaMtxIsPlayable, outputIsPlayable, playlistHasSegments } from "./readiness";

const MEDIA = "#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2.000000,\nlss_1_720p_00000.ts\n";
const EMPTY = "#EXTM3U\n#EXT-X-TARGETDURATION:2\n";

let directory = "";

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "live-readiness-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("playlistHasSegments", () => {
  it("is true once a segment is listed", () => {
    expect(playlistHasSegments(MEDIA)).toBe(true);
    expect(playlistHasSegments(EMPTY)).toBe(false);
  });
});

describe("outputIsPlayable", () => {
  it("is false before FFmpeg wrote anything", async () => {
    expect(await outputIsPlayable(directory, ["720p"])).toBe(false);
  });

  it("is false while a rendition has no segment or no playlist yet", async () => {
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    await writeFile(path.join(directory, "720p.m3u8"), MEDIA);
    await writeFile(path.join(directory, "480p.m3u8"), EMPTY);

    expect(await outputIsPlayable(directory, ["720p", "480p"])).toBe(false);
    expect(await outputIsPlayable(directory, ["720p", "360p"])).toBe(false);
  });

  it("is true once the master exists and every rendition lists a segment", async () => {
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    await writeFile(path.join(directory, "720p.m3u8"), MEDIA);
    await writeFile(path.join(directory, "480p.m3u8"), MEDIA);

    expect(await outputIsPlayable(directory, ["720p", "480p"])).toBe(true);
  });

  it("needs the master playlist too", async () => {
    await writeFile(path.join(directory, "source.m3u8"), MEDIA);

    expect(await outputIsPlayable(directory, ["source"])).toBe(false);
  });

  it("fails on a read error other than a missing file", async () => {
    await expect(outputIsPlayable(path.join(directory, "index.m3u8", "nested"), ["x"])).resolves.toBe(false);
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    await expect(outputIsPlayable(directory, ["index.m3u8/x"])).rejects.toThrow();
  });
});

describe("mediaMtxIsPlayable", () => {
  const hls = { url: "http://mediamtx:8888", secret: "cdn-secret" };

  /** A fetch that answers each path's multivariant playlist with the given status, recording what it was asked. */
  function fakeFetch(statuses: Record<string, number>) {
    const asked: { url: string; authorization: string | null }[] = [];
    const fetchImpl = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url = input instanceof Request ? input.url : input.toString();
      asked.push({ url, authorization: new Headers(init?.headers).get("authorization") });
      const status = statuses[new URL(url).pathname] ?? 404;
      return new Response(status === 200 ? "#EXTM3U\n" : "", { status });
    };
    return { asked, fetchImpl };
  }

  it("is true once MediaMTX answers for every path, asked as its CDN", async () => {
    const { asked, fetchImpl } = fakeFetch({ "/live/ls_1/720p/index.m3u8": 200, "/live/ls_1/480p/index.m3u8": 200 });

    expect(await mediaMtxIsPlayable(hls, ["live/ls_1/720p", "live/ls_1/480p"], fetchImpl)).toBe(true);
    expect(asked).toEqual([
      { url: "http://mediamtx:8888/live/ls_1/720p/index.m3u8", authorization: "Bearer cdn-secret" },
      { url: "http://mediamtx:8888/live/ls_1/480p/index.m3u8", authorization: "Bearer cdn-secret" },
    ]);
  });

  it("is false while a path has no publisher yet (404)", async () => {
    const { fetchImpl } = fakeFetch({ "/live/ls_1/720p/index.m3u8": 200 });

    expect(await mediaMtxIsPlayable(hls, ["live/ls_1/720p", "live/ls_1/480p"], fetchImpl)).toBe(false);
  });

  it("fails on any other answer, so the check is retried rather than read as not ready", async () => {
    const { fetchImpl } = fakeFetch({ "/live/ls_1/index.m3u8": 500 });

    await expect(mediaMtxIsPlayable(hls, ["live/ls_1"], fetchImpl)).rejects.toThrow(
      "MediaMTX answered 500 for live/ls_1",
    );
  });
});
