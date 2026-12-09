import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { LiveRecordingJobData } from "@vidcastx/queue/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { RecordingReport } from "../api";
import { JoinError, joinSegments } from "./join";
import { joinedDir, processRecording } from "./process-recording";
import { streamRecordingDir } from "./segments";

const run = promisify(execFile);

// Real FFmpeg rendering and joining media on a shared CI runner.
vi.setConfig({ testTimeout: 120_000 });

let root = "";

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "live-recording-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/**
 * Render `seconds` of test pattern and tone as a fragmented MP4, the way
 * MediaMTX records (`recordFormat: fmp4`): H.264 and AAC, moov first, then
 * fragments, a keyframe every second.
 */
async function recordSegment(file: string, seconds: number, pattern: "testsrc2" | "smptebars"): Promise<void> {
  await run("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    `${pattern}=size=320x240:rate=25:duration=${String(seconds)}`,
    "-f",
    "lavfi",
    "-i",
    `sine=frequency=440:sample_rate=48000:duration=${String(seconds)}`,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    "-g",
    "25",
    "-c:a",
    "aac",
    "-shortest",
    "-f",
    "mp4",
    "-movflags",
    "frag_keyframe+empty_moov+default_base_moof",
    "-y",
    file,
  ]);
}

const ProbeSchema = z.object({
  format: z.object({ duration: z.string(), format_name: z.string() }),
  streams: z.array(z.object({ codec_type: z.string(), codec_name: z.string(), nb_read_packets: z.string() })),
});

async function probe(file: string) {
  const { stdout } = await run("ffprobe", [
    "-v",
    "error",
    "-count_packets",
    "-show_entries",
    "format=duration,format_name:stream=codec_type,codec_name,nb_read_packets",
    "-of",
    "json",
    file,
  ]);
  const parsed = ProbeSchema.parse(JSON.parse(stdout));
  const packets = (type: string) => Number(parsed.streams.find((s) => s.codec_type === type)?.nb_read_packets ?? 0);
  return {
    duration: Number(parsed.format.duration),
    formatName: parsed.format.format_name,
    codecs: parsed.streams.map((s) => s.codec_name).toSorted(),
    videoPackets: packets("video"),
    audioPackets: packets("audio"),
  };
}

describe("joinSegments", () => {
  it("joins fMP4 segments into one MP4 without re-encoding", async () => {
    const first = path.join(root, "first.mp4");
    const second = path.join(root, "second.mp4");
    await recordSegment(first, 3, "testsrc2");
    await recordSegment(second, 2, "smptebars");
    const output = path.join(root, "joined.mp4");

    await joinSegments([first, second], output);

    const [a, b, joined] = await Promise.all([probe(first), probe(second), probe(output)]);
    expect(joined.formatName).toContain("mp4");
    expect(joined.codecs).toEqual(["aac", "h264"]);
    // Copied, not re-encoded: every video packet of both segments, and nothing else.
    expect(joined.videoPackets).toBe(a.videoPackets + b.videoPackets);
    expect(joined.duration).toBeGreaterThan(4.5);
    expect(joined.duration).toBeLessThan(5.6);
    // The concat list is cleaned up.
    expect(await readdir(root)).toEqual(["first.mp4", "joined.mp4", "second.mp4"]);
  });

  it("throws a JoinError with FFmpeg's reason when a segment is not media", async () => {
    const broken = path.join(root, "broken.mp4");
    await writeFile(broken, "not a video");

    await expect(joinSegments([broken], path.join(root, "out.mp4"))).rejects.toThrow(JoinError);
  });
});

/** Lay out MediaMTX's recordings of stream `ls_1`, as finished files (not written for a minute). */
async function recordings(names: string[]): Promise<string[]> {
  const directory = streamRecordingDir(root, "ls_1");
  await mkdir(directory, { recursive: true });
  const source = path.join(root, "source.mp4");
  await recordSegment(source, 2, "testsrc2");
  const finished = new Date(Date.now() - 60_000);
  const files = names.map((name) => path.join(directory, `${name}.mp4`));
  for (const file of files) {
    await copyFile(source, file);
    await utimes(file, finished, finished);
  }
  await rm(source);
  return files;
}

function fakeDeps(answer: "reported" | "gone" = "reported") {
  const uploads: { key: string; probe: Awaited<ReturnType<typeof probe>> }[] = [];
  const reports: { sessionId: string; videoId: string; report: RecordingReport }[] = [];
  const removed: string[] = [];
  return {
    uploads,
    reports,
    removed,
    deps: {
      recordingsDir: root,
      quietMs: 1000,
      maxSettleMs: 5000,
      settlePollMs: 100,
      upload: async (key: string, file: string) => {
        uploads.push({ key, probe: await probe(file) });
      },
      remove: (key: string) => {
        removed.push(key);
        return Promise.resolve();
      },
      api: {
        reportRecording: (sessionId: string, videoId: string, report: RecordingReport) => {
          reports.push({ sessionId, videoId, report });
          return Promise.resolve(answer);
        },
      },
    },
  };
}

describe("processRecording", () => {
  const SESSION_START = new Date("2026-12-09T10:00:00.000Z");

  function jobData(overrides: Partial<LiveRecordingJobData> = {}): LiveRecordingJobData {
    return {
      sessionId: "lss_1",
      streamId: "ls_1",
      orgId: "org_1",
      videoId: "vid_1",
      uploadKey: "raw/org_1/vid_1.mp4",
      startedAt: SESSION_START.toISOString(),
      endedAt: "2026-12-09T11:00:00.000Z",
      ...overrides,
    };
  }

  it("joins a session's segments across a reconnect, uploads them, reports it and deletes them", async () => {
    // Before the drop, after the reconnect, and the next session's first segment.
    const [beforeDrop, afterReconnect, nextSession] = await recordings([
      "2026-12-09_10-00-00-250000",
      "2026-12-09_10-20-31-000000",
      "2026-12-09_11-00-04-000000",
    ]);
    const { deps, uploads, reports, removed } = fakeDeps();

    const outcome = await processRecording(jobData(), deps);

    expect(outcome).toBe("uploaded");
    expect(uploads).toHaveLength(1);
    expect(uploads[0]?.key).toBe("raw/org_1/vid_1.mp4");
    // One recording of both parts: about 2 s each.
    expect(uploads[0]?.probe.duration).toBeGreaterThan(3.5);
    expect(uploads[0]?.probe.codecs).toEqual(["aac", "h264"]);
    expect(reports).toEqual([{ sessionId: "lss_1", videoId: "vid_1", report: { outcome: "uploaded" } }]);
    expect(removed).toEqual([]);
    const left = await readdir(streamRecordingDir(root, "ls_1"));
    expect(left).toEqual([path.basename(nextSession ?? "")]);
    expect(left).not.toContain(path.basename(beforeDrop ?? ""));
    expect(left).not.toContain(path.basename(afterReconnect ?? ""));
    expect(await readdir(joinedDir(root))).toEqual([]);
  });

  it("deletes the upload and the segments when the session was deleted meanwhile", async () => {
    await recordings(["2026-12-09_10-00-00-250000"]);
    const { deps, uploads, removed } = fakeDeps("gone");

    const outcome = await processRecording(jobData(), deps);

    expect(outcome).toBe("gone");
    expect(uploads.map((upload) => upload.key)).toEqual(["raw/org_1/vid_1.mp4"]);
    expect(removed).toEqual(["raw/org_1/vid_1.mp4"]);
    expect(await readdir(streamRecordingDir(root, "ls_1"))).toEqual([]);
  });

  it("only deletes the segments of a session whose recording is not kept", async () => {
    await recordings(["2026-12-09_10-00-00-250000"]);
    const { deps, uploads, reports } = fakeDeps();

    const outcome = await processRecording(jobData({ videoId: null, uploadKey: null }), deps);

    expect(outcome).toBe("discarded");
    expect(uploads).toEqual([]);
    expect(reports).toEqual([]);
    expect(await readdir(streamRecordingDir(root, "ls_1"))).toEqual([]);
  });

  it("fails the video when nothing was recorded", async () => {
    const { deps, uploads, reports } = fakeDeps();

    expect(await processRecording(jobData(), deps)).toBe("empty");
    expect(uploads).toEqual([]);
    expect(reports).toEqual([
      { sessionId: "lss_1", videoId: "vid_1", report: { outcome: "failed", reason: "No recorded segments found" } },
    ]);
  });

  it("keeps the segments when the upload fails, so a retry can start over", async () => {
    const files = await recordings(["2026-12-09_10-00-00-250000"]);
    const { deps, reports } = fakeDeps();
    const failing = { ...deps, upload: () => Promise.reject(new Error("storage unavailable")) };

    await expect(processRecording(jobData(), failing)).rejects.toThrow("storage unavailable");

    expect(reports).toEqual([]);
    expect(await readdir(streamRecordingDir(root, "ls_1"))).toEqual(files.map((file) => path.basename(file)));
    expect(await readdir(joinedDir(root))).toEqual([]);
  });
});
