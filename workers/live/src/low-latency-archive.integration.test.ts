import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ARCHIVE_MARGIN_SEGMENTS, LowLatencyArchive } from "./low-latency-archive";

const PREFIX = "0a1b2c3d4e5f";
const MTX_PATH = "live/ls_1/720p";
const HLS = { url: "http://mediamtx:8888", secret: "s".repeat(40) };

let directory = "";

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "live-ll-archive-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

/** A stand-in for MediaMTX's HLS server: a sliding window of 1 s segments, `first` to `last`. */
class FakeMediaMtx {
  first = 0;
  last = -1;
  prefix = PREFIX;
  readonly requests: { url: string; authorization: string | null }[] = [];

  media(): string {
    const lines = [
      "#EXTM3U",
      `#EXT-X-MEDIA-SEQUENCE:${String(this.first)}`,
      `#EXT-X-MAP:URI="${this.prefix}_video1_init.mp4"`,
    ];
    for (let msn = this.first; msn <= this.last; msn++) {
      lines.push(
        `#EXT-X-PROGRAM-DATE-TIME:${new Date(Date.UTC(2026, 11, 9, 10, 0, msn)).toISOString()}`,
        "#EXTINF:1.00000,",
        `${this.prefix}_video1_seg${String(msn)}.mp4`,
      );
    }
    lines.push(`#EXT-X-PRELOAD-HINT:TYPE=PART,URI="${this.prefix}_video1_part999.mp4"`);
    return `${lines.join("\n")}\n`;
  }

  answer(file: string): Response {
    if (file === "index.m3u8") return new Response("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nvideo1_stream.m3u8\n");
    if (file === "video1_stream.m3u8") return new Response(this.media());
    const segment = new RegExp(`^${this.prefix}_video1_seg(\\d+)\\.mp4$`).exec(file);
    const msn = Number(segment?.[1] ?? Number.NaN);
    if (file === `${this.prefix}_video1_init.mp4` || (msn >= this.first && msn <= this.last)) {
      return new Response(`${file} bytes`);
    }
    return new Response(null, { status: 404 });
  }

  readonly fetch: typeof fetch = (input, init) => {
    const url = urlOf(input);
    const headers = new Headers(init?.headers);
    this.requests.push({ url, authorization: headers.get("authorization") });
    const prefix = `${HLS.url}/${MTX_PATH}/`;
    return Promise.resolve(
      url.startsWith(prefix) ? this.answer(url.slice(prefix.length)) : new Response(null, { status: 404 }),
    );
  };

  /** MediaMTX completed segments up to `last`, keeping 7. */
  advance(last: number): void {
    this.last = last;
    this.first = Math.max(0, last - 6);
  }
}

/** MediaMTX without the path: every request is a 404. */
const nothingFetched: typeof fetch = () => Promise.resolve(new Response(null, { status: 404 }));

function archiveOf(mediaMtx: FakeMediaMtx, windowSeconds: number): LowLatencyArchive {
  return new LowLatencyArchive([{ rendition: "720p", mtxPath: MTX_PATH }], {
    hls: HLS,
    directory,
    windowSeconds,
    fetchImpl: mediaMtx.fetch,
  });
}

async function segmentsOnDisk(): Promise<number[]> {
  const names = await readdir(directory);
  return names
    .flatMap((name) => {
      const msn = /^720p-[0-9a-f]+_video1_seg(\d+)\.mp4$/.exec(name)?.[1];
      return msn === undefined ? [] : [Number(msn)];
    })
    .toSorted((a, b) => a - b);
}

async function index(): Promise<string> {
  return readFile(path.join(directory, "ll-720p-video1_stream.m3u8"), "utf8");
}

describe("LowLatencyArchive", () => {
  it("copies each segment MediaMTX completes and indexes the DVR window, past MediaMTX's own", async () => {
    const mediaMtx = new FakeMediaMtx();
    const archive = archiveOf(mediaMtx, 20);

    for (let last = 0; last <= 30; last++) {
      mediaMtx.advance(last);
      await archive.poll();
    }

    const text = await index();
    // 20 s of 1 s segments: 11 to 30, while MediaMTX only holds 24 to 30.
    expect(text).toContain("#EXT-X-MEDIA-SEQUENCE:11\n");
    expect(text).toContain(`#EXT-X-MAP:URI="${PREFIX}_video1_init.mp4"`);
    expect(text).toContain("#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:11.000Z");
    expect(text.split("\n").filter((line) => line.endsWith(".mp4"))).toHaveLength(20);
    // On disk: the window and the margin behind it, nothing older; the init section; no parts.
    const onDisk = await segmentsOnDisk();
    expect(onDisk[0]).toBe(11 - ARCHIVE_MARGIN_SEGMENTS);
    expect(onDisk.at(-1)).toBe(30);
    const files = await readdir(directory);
    expect(files).toContain(`720p-${PREFIX}_video1_init.mp4`);
    expect(files.some((name) => name.includes("part"))).toBe(false);
    expect(await readFile(path.join(directory, `720p-${PREFIX}_video1_seg30.mp4`), "utf8")).toBe(
      `${PREFIX}_video1_seg30.mp4 bytes`,
    );
    // Read as MediaMTX's CDN.
    expect(mediaMtx.requests.every((request) => request.authorization === `Bearer ${HLS.secret}`)).toBe(true);
  });

  it("starts the window over when MediaMTX restarts the path (new muxer, numbering from 0)", async () => {
    const mediaMtx = new FakeMediaMtx();
    const archive = archiveOf(mediaMtx, 60);
    for (let last = 0; last <= 10; last++) {
      mediaMtx.advance(last);
      await archive.poll();
    }

    mediaMtx.prefix = "ffffffffffff";
    mediaMtx.advance(2);
    await archive.poll();

    const text = await index();
    expect(text).toContain("#EXT-X-MEDIA-SEQUENCE:0\n");
    expect(text).toContain('#EXT-X-MAP:URI="ffffffffffff_video1_init.mp4"');
    expect(text).not.toContain(PREFIX);
    expect((await readdir(directory)).some((name) => name.includes(PREFIX))).toBe(false);
  });

  it("starts over after a gap it could not copy", async () => {
    const mediaMtx = new FakeMediaMtx();
    const archive = archiveOf(mediaMtx, 60);
    mediaMtx.advance(3);
    await archive.poll();

    // The worker missed 4 to 9: MediaMTX dropped them meanwhile.
    mediaMtx.advance(16);
    await archive.poll();

    expect(await index()).toContain("#EXT-X-MEDIA-SEQUENCE:10\n");
    expect(await segmentsOnDisk()).toEqual([10, 11, 12, 13, 14, 15, 16]);
  });

  it("writes nothing while MediaMTX has no output for the path", async () => {
    const empty = new LowLatencyArchive([{ rendition: "720p", mtxPath: MTX_PATH }], {
      hls: HLS,
      directory,
      windowSeconds: 60,
      fetchImpl: nothingFetched,
    });

    await empty.poll();

    expect(await readdir(directory)).toEqual([]);
  });
});
