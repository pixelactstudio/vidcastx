import { describe, expect, it, vi } from "vitest";

import type { StreamHealth } from "./stream-health";
import { LiveFiles } from "./live-files";
import { healthFromProbe, healthProbeArgs, parseStatsPath, StreamHealthMonitor } from "./stream-health";

const MEASURED_AT = new Date("2026-12-09T10:00:00.000Z");

/** ffprobe's packets for `seconds` of video at `fps`, every packet `bytes` long, a keyframe every `gop` frames. */
function packets(fps: number, seconds: number, bytes: number, gop: number) {
  return Array.from({ length: fps * seconds + 1 }, (_, index) => ({
    pts_time: (index / fps).toFixed(6),
    size: String(bytes),
    flags: index % gop === 0 ? "K__" : "___",
  }));
}

describe("healthFromProbe", () => {
  it("measures 10 fps, 100 kbit/s and a keyframe a second from two seconds of packets", () => {
    // 21 packets of 1,250 bytes (10,000 bits) over 2 s: 10 frames a second, 100,000 bit/s.
    const output = { streams: [{ width: 1280, height: 720 }], packets: packets(10, 2, 1250, 10) };

    expect(healthFromProbe(output, MEASURED_AT)).toEqual({
      measuredAt: "2026-12-09T10:00:00.000Z",
      sampleSeconds: 6,
      width: 1280,
      height: 720,
      frameRate: 10,
      videoBitrateKbps: 100,
      keyframeIntervalSeconds: 1,
    });
  });

  it("measures 30 fps with keyframes every 2 s, and leaves packets in decode order sorted by time", () => {
    // OBS with B-frames sends packets out of presentation order.
    const ordered = packets(30, 6, 5000, 60);
    const shuffled = [ordered[0], ordered[2], ordered[1], ...ordered.slice(3)];
    const health = healthFromProbe({ streams: [{ width: 1920, height: 1080 }], packets: shuffled }, MEASURED_AT);

    expect(health.frameRate).toBe(30);
    // 5,000 bytes × 8 × 30 frames a second = 1,200 kbit/s.
    expect(health.videoBitrateKbps).toBe(1200);
    expect(health.keyframeIntervalSeconds).toBe(2);
  });

  it("reports no keyframe interval with a single keyframe in the sample", () => {
    const health = healthFromProbe({ streams: [{}], packets: packets(25, 4, 100, 1000) }, MEASURED_AT);

    expect(health.keyframeIntervalSeconds).toBeNull();
    expect(health.width).toBeNull();
    expect(health.frameRate).toBe(25);
  });

  it("reports nothing measured from an empty or unreadable sample", () => {
    const empty = healthFromProbe({}, MEASURED_AT);
    expect(empty).toMatchObject({ frameRate: null, videoBitrateKbps: null, keyframeIntervalSeconds: null });

    const garbage = healthFromProbe(
      { packets: [{ pts_time: "N/A", size: "12" }, { pts_time: "1.0" }, { pts_time: "1.0", size: "10" }] },
      MEASURED_AT,
    );
    expect(garbage).toMatchObject({ frameRate: null, videoBitrateKbps: null });
  });

  it("refuses output that is not ffprobe's", () => {
    expect(() => healthFromProbe({ packets: "nope" }, MEASURED_AT)).toThrow();
  });
});

describe("healthProbeArgs", () => {
  it("reads only the video packets of a few seconds, over RTSP on TCP, without decoding", () => {
    const args = healthProbeArgs("rtsp://live-worker:secret@mediamtx:8554/live/ls_1");

    expect(args.join(" ")).toContain("-rtsp_transport tcp");
    expect(args.join(" ")).toContain("-select_streams v:0 -read_intervals %+6");
    expect(args.join(" ")).toContain("-show_entries stream=width,height:packet=pts_time,size,flags -of json");
    expect(args.at(-1)).toBe("rtsp://live-worker:secret@mediamtx:8554/live/ls_1");
  });
});

describe("parseStatsPath", () => {
  it("reads the stream of /stats/<id> and nothing else", () => {
    expect(parseStatsPath("/stats/ls_abc")).toBe("ls_abc");
    expect(parseStatsPath("/stats/ls_abc/x")).toBeNull();
    expect(parseStatsPath("/stats/../etc")).toBeNull();
    expect(parseStatsPath("/live/ls_abc/index.m3u8")).toBeNull();
  });
});

function health(measuredAt: string): StreamHealth {
  return {
    measuredAt,
    sampleSeconds: 6,
    width: 1280,
    height: 720,
    frameRate: 30,
    videoBitrateKbps: 3000,
    keyframeIntervalSeconds: 2,
  };
}

/** A sampler whose samples the test finishes by hand. */
function controlledSampler() {
  const pending: { url: string; resolve: (value: StreamHealth) => void; reject: (error: Error) => void }[] = [];
  const sample = vi.fn(
    (url: string) =>
      new Promise<StreamHealth>((resolve, reject) => {
        pending.push({ url, resolve, reject });
      }),
  );
  return { sample, pending };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function monitorWith(sample: (url: string) => Promise<StreamHealth>, files: LiveFiles, clock: { now: number }) {
  return new StreamHealthMonitor({
    files,
    inputUrl: (streamId) => `rtsp://live-worker:s3cret@mediamtx:8554/live/${streamId}`,
    redact: (text) => text.split("s3cret").join("***"),
    sample,
    refreshMs: 10_000,
    now: () => clock.now,
  });
}

describe("StreamHealthMonitor", () => {
  it("knows only the streams this worker runs", () => {
    const { sample } = controlledSampler();
    const monitor = monitorWith(sample, new LiveFiles(), { now: 0 });

    expect(monitor.read("ls_other")).toBeNull();
    expect(sample).not.toHaveBeenCalled();
  });

  it("answers at once, samples in the background, and serves the sample once it is done", async () => {
    const files = new LiveFiles();
    files.publish("ls_1", "lss_1", "/tmp/unused");
    const { sample, pending } = controlledSampler();
    const monitor = monitorWith(sample, files, { now: 0 });

    expect(monitor.read("ls_1")).toEqual({ health: null });
    expect(pending.map((p) => p.url)).toEqual(["rtsp://live-worker:s3cret@mediamtx:8554/live/ls_1"]);

    pending[0]?.resolve(health("2026-12-09T10:00:06.000Z"));
    await settle();
    expect(monitor.read("ls_1")).toEqual({ health: health("2026-12-09T10:00:06.000Z") });
  });

  it("runs one sample at a time and at most one per refresh interval", async () => {
    const files = new LiveFiles();
    files.publish("ls_1", "lss_1", "/tmp/unused");
    const clock = { now: 0 };
    const { sample, pending } = controlledSampler();
    const monitor = monitorWith(sample, files, clock);

    monitor.read("ls_1");
    clock.now = 20_000;
    monitor.read("ls_1");
    expect(sample).toHaveBeenCalledTimes(1);

    pending[0]?.resolve(health("2026-12-09T10:00:06.000Z"));
    await settle();
    clock.now = 25_000;
    monitor.read("ls_1");
    expect(sample).toHaveBeenCalledTimes(2);

    pending[1]?.resolve(health("2026-12-09T10:00:31.000Z"));
    await settle();
    clock.now = 30_000;
    monitor.read("ls_1");
    expect(sample).toHaveBeenCalledTimes(2);
  });

  it("keeps the last sample when one fails, logs the failure without the read secret, and retries later", async () => {
    const files = new LiveFiles();
    files.publish("ls_1", "lss_1", "/tmp/unused");
    const clock = { now: 0 };
    const { sample, pending } = controlledSampler();
    const monitor = monitorWith(sample, files, clock);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    monitor.read("ls_1");
    pending[0]?.resolve(health("2026-12-09T10:00:06.000Z"));
    await settle();
    clock.now = 10_000;
    monitor.read("ls_1");
    pending[1]?.reject(new Error("ffprobe could not open rtsp://live-worker:s3cret@mediamtx:8554/live/ls_1"));
    await settle();

    expect(monitor.read("ls_1")).toEqual({ health: health("2026-12-09T10:00:06.000Z") });
    const message = String(logged.mock.calls[0]?.[0]);
    expect(message).toContain("could not sample");
    expect(message).not.toContain("s3cret");
    clock.now = 20_000;
    monitor.read("ls_1");
    expect(sample).toHaveBeenCalledTimes(3);
    logged.mockRestore();
  });

  it("starts over for a new session and forgets streams it no longer runs", async () => {
    const files = new LiveFiles();
    files.publish("ls_1", "lss_1", "/tmp/unused");
    const { sample, pending } = controlledSampler();
    const monitor = monitorWith(sample, files, { now: 0 });

    monitor.read("ls_1");
    pending[0]?.resolve(health("2026-12-09T10:00:06.000Z"));
    await settle();

    files.publish("ls_1", "lss_2", "/tmp/unused");
    expect(monitor.read("ls_1")).toEqual({ health: null });

    files.withdraw("ls_1", "lss_2");
    expect(monitor.read("ls_1")).toBeNull();
  });
});
