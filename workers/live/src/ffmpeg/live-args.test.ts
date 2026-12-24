import { describe, expect, it } from "vitest";

import {
  buildLowLatencyLiveArgs,
  buildPassthroughLiveArgs,
  buildStandardLiveArgs,
  ingestHlsUrlOf,
  ingestHostOf,
  liveInputUrl,
  liveRenditionUrl,
  lowLatencyMaster,
  liveSourceFps,
  liveVariants,
  liveWindowSegments,
  passthroughMaster,
  redactSecret,
} from "./live-args";

const OPTIONS = {
  inputUrl: "rtsp://live-worker:s3cret@mediamtx:8554/live/ls_1",
  outputDir: "/data/ls_1/lss_1",
  sessionId: "lss_1",
  encoder: "libx264",
};

function valueAfter(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

function valuesAfter(args: string[], flag: string): string[] {
  return args.flatMap((arg, index) => (arg === flag ? [args[index + 1] ?? ""] : []));
}

describe("liveVariants", () => {
  it("gives a 1080p30 input the on-demand ladder", () => {
    expect(liveVariants({ height: 1080, fps: 30, hasAudio: true }).map((v) => v.name)).toEqual([
      "1080p",
      "720p",
      "480p",
    ]);
  });

  it("caps the ladder at the input's height", () => {
    expect(liveVariants({ height: 720, fps: 30, hasAudio: true }).map((v) => v.height)).toEqual([720, 480]);
    expect(liveVariants({ height: 360, fps: 30, hasAudio: true }).map((v) => v.height)).toEqual([360]);
  });

  it("keeps a 60 fps input's high frame rate rungs", () => {
    expect(liveVariants({ height: 720, fps: 60, hasAudio: true }).map((v) => v.name)).toEqual([
      "720p",
      "720p60",
      "480p",
    ]);
  });

  it("does not take an RTSP time base for a frame rate", () => {
    expect(liveVariants({ height: 1080, fps: 90_000, hasAudio: true }).map((v) => v.name)).toEqual([
      "1080p",
      "1080p60",
      "720p",
      "720p60",
      "480p",
    ]);
  });
});

describe("liveSourceFps", () => {
  it("rounds, caps at 60 and falls back to 30 for nonsense", () => {
    expect(liveSourceFps(29.97)).toBe(30);
    expect(liveSourceFps(144)).toBe(60);
    expect(liveSourceFps(0)).toBe(30);
    expect(liveSourceFps(Number.NaN)).toBe(30);
  });
});

describe("live encoding settings (CFGM-15)", () => {
  it("stops the ladder at LIVE_MAX_HEIGHT, and never goes above the input", () => {
    expect(liveVariants({ height: 1080, fps: 30, hasAudio: true }, 720).map((v) => v.height)).toEqual([720, 480]);
    expect(liveVariants({ height: 480, fps: 30, hasAudio: true }, 720).map((v) => v.height)).toEqual([480]);
  });

  it("encodes with LIVE_PRESET when set", () => {
    const variants = liveVariants({ height: 720, fps: 30, hasAudio: true });
    const args = buildStandardLiveArgs({ ...OPTIONS, preset: "superfast" }, variants, true);

    expect(valuesAfter(args, "-preset")).toEqual(["superfast", "superfast"]);
  });
});

describe("buildStandardLiveArgs", () => {
  const variants = liveVariants({ height: 720, fps: 30, hasAudio: true });

  it("reads MediaMTX over RTSP on TCP with a socket timeout, without stdin", () => {
    const args = buildStandardLiveArgs(OPTIONS, variants, true);

    expect(args).toContain("-nostdin");
    expect(valueAfter(args, "-rtsp_transport")).toBe("tcp");
    expect(valueAfter(args, "-timeout")).toBe("10000000");
    expect(valueAfter(args, "-i")).toBe(OPTIONS.inputUrl);
    expect(args.indexOf("-rtsp_transport")).toBeLessThan(args.indexOf("-i"));
  });

  it("bounds the input analysis, so a WebRTC source starts encoding instead of being analyzed until it ends", () => {
    const args = buildStandardLiveArgs(OPTIONS, variants, true);

    expect(valueAfter(args, "-analyzeduration")).toBe("2000000");
    expect(valueAfter(args, "-probesize")).toBe("1000000");
    expect(args.indexOf("-analyzeduration")).toBeLessThan(args.indexOf("-i"));
  });

  it("stamps the input with arrival times only for a WebRTC source", () => {
    const webrtc = buildStandardLiveArgs({ ...OPTIONS, arrivalTimestamps: true }, variants, true);

    expect(valueAfter(webrtc, "-use_wallclock_as_timestamps")).toBe("1");
    expect(webrtc.indexOf("-use_wallclock_as_timestamps")).toBeLessThan(webrtc.indexOf("-i"));
    expect(buildStandardLiveArgs(OPTIONS, variants, true)).not.toContain("-use_wallclock_as_timestamps");
  });

  it("encodes every rendition at its bitrate with 2 s keyframes and a live preset, no CRF", () => {
    const args = buildStandardLiveArgs(OPTIONS, variants, true);

    expect(valueAfter(args, "-c:v:0")).toBe("libx264");
    expect(valueAfter(args, "-b:v:0")).toBe("2800k");
    expect(valueAfter(args, "-filter:v:1")).toBe("scale=-2:480");
    expect(valueAfter(args, "-g:v:0")).toBe("60");
    expect(valueAfter(args, "-g:v:1")).toBe("60");
    expect(valueAfter(args, "-sc_threshold:v:1")).toBe("0");
    expect(valuesAfter(args, "-preset")).toEqual(["veryfast", "veryfast"]);
    expect(args).not.toContain("-crf");
  });

  it("writes 2 s segments in a 6 segment sliding window, continuing the playlists after a restart", () => {
    const args = buildStandardLiveArgs(OPTIONS, variants, true);

    expect(valueAfter(args, "-f")).toBe("hls");
    expect(valueAfter(args, "-hls_time")).toBe("2");
    expect(valueAfter(args, "-hls_list_size")).toBe("6");
    expect(valueAfter(args, "-hls_delete_threshold")).toBe("3");
    expect(valueAfter(args, "-hls_flags")?.split("+")).toEqual([
      "delete_segments",
      "append_list",
      "program_date_time",
      "independent_segments",
    ]);
    expect(args).not.toContain("-hls_playlist_type");
  });

  it("names the master playlist index.m3u8, one playlist per rendition and session-scoped segments", () => {
    const args = buildStandardLiveArgs(OPTIONS, variants, true);

    expect(valueAfter(args, "-master_pl_name")).toBe("index.m3u8");
    expect(valueAfter(args, "-var_stream_map")).toBe("v:0,a:0,name:720p v:1,a:1,name:480p");
    expect(valueAfter(args, "-hls_segment_filename")).toBe("/data/ls_1/lss_1/lss_1_%v_%05d.ts");
    expect(args.at(-1)).toBe("/data/ls_1/lss_1/%v.m3u8");
  });

  it("maps no audio for a silent input", () => {
    const args = buildStandardLiveArgs(OPTIONS, variants, false);

    expect(args).not.toContain("0:a:0");
    expect(args).not.toContain("-c:a:0");
    expect(valueAfter(args, "-var_stream_map")).toBe("v:0,name:720p v:1,name:480p");
  });

  it("uses a hardware encoder when configured", () => {
    expect(valueAfter(buildStandardLiveArgs({ ...OPTIONS, encoder: "h264_nvenc" }, variants, true), "-c:v:0")).toBe(
      "h264_nvenc",
    );
  });
});

describe("liveWindowSegments", () => {
  it("keeps the 6 segment (12 s) window without DVR", () => {
    expect(liveWindowSegments()).toBe(6);
    expect(liveWindowSegments(0)).toBe(6);
  });

  it("never lists fewer segments than the plain window", () => {
    expect(liveWindowSegments(4)).toBe(6);
    expect(liveWindowSegments(12)).toBe(6);
  });

  it("covers a DVR window with whole 2 s segments", () => {
    expect(liveWindowSegments(60)).toBe(30);
    expect(liveWindowSegments(61)).toBe(31);
    expect(liveWindowSegments(4 * 3600)).toBe(7200);
  });

  it("caps a window over 24 hours and ignores nonsense", () => {
    expect(liveWindowSegments(48 * 3600)).toBe(43_200);
    expect(liveWindowSegments(-30)).toBe(6);
    expect(liveWindowSegments(Number.NaN)).toBe(6);
    expect(liveWindowSegments(Number.POSITIVE_INFINITY)).toBe(6);
  });
});

describe("the DVR window in the HLS arguments", () => {
  const variants = liveVariants({ height: 720, fps: 30, hasAudio: true });

  it("lists the whole window in every standard rendition, still deleting what falls out of it", () => {
    const args = buildStandardLiveArgs({ ...OPTIONS, playlistSegments: 1800 }, variants, true);

    expect(valueAfter(args, "-hls_list_size")).toBe("1800");
    expect(valueAfter(args, "-hls_delete_threshold")).toBe("3");
    expect(valueAfter(args, "-hls_flags")?.split("+")).toContain("delete_segments");
    // A sliding window, not an EVENT playlist: segments older than the window go.
    expect(args).not.toContain("-hls_playlist_type");
  });

  it("lists the whole window in a passthrough stream", () => {
    const args = buildPassthroughLiveArgs({ ...OPTIONS, playlistSegments: 300 });

    expect(valueAfter(args, "-hls_list_size")).toBe("300");
    expect(valueAfter(args, "-hls_flags")?.split("+")).toContain("delete_segments");
  });
});

describe("buildPassthroughLiveArgs", () => {
  it("copies video and, when there is one, audio without re-encoding", () => {
    const args = buildPassthroughLiveArgs(OPTIONS);

    expect(valuesAfter(args, "-map")).toEqual(["0:v:0", "0:a:0?"]);
    expect(valueAfter(args, "-c")).toBe("copy");
    expect(args).not.toContain("-c:v:0");
    expect(args).not.toContain("-var_stream_map");
    expect(args).not.toContain("-analyzeduration");
    expect(buildPassthroughLiveArgs({ ...OPTIONS, arrivalTimestamps: true })).not.toContain(
      "-use_wallclock_as_timestamps",
    );
  });

  it("writes one source rendition with the same window, without claiming independent segments", () => {
    const args = buildPassthroughLiveArgs(OPTIONS);

    expect(valueAfter(args, "-hls_time")).toBe("2");
    expect(valueAfter(args, "-hls_list_size")).toBe("6");
    expect(valueAfter(args, "-hls_flags")).toBe("delete_segments+append_list+program_date_time");
    expect(valueAfter(args, "-hls_segment_filename")).toBe("/data/ls_1/lss_1/lss_1_source_%05d.ts");
    expect(args.at(-1)).toBe("/data/ls_1/lss_1/source.m3u8");
    expect(valueAfter(args, "-rtsp_transport")).toBe("tcp");
  });
});

describe("passthroughMaster", () => {
  it("lists the source rendition", () => {
    expect(passthroughMaster()).toBe("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-STREAM-INF:BANDWIDTH=6000000\nsource.m3u8\n");
  });
});

describe("liveInputUrl", () => {
  it("reads live/<stream id> as the live-worker user", () => {
    expect(liveInputUrl({ host: "mediamtx", port: 8554, readSecret: "s3cret", streamId: "ls_1" })).toBe(
      "rtsp://live-worker:s3cret@mediamtx:8554/live/ls_1",
    );
  });

  it("escapes a secret with URL characters", () => {
    expect(liveInputUrl({ host: "h", port: 1, readSecret: "a/b@c", streamId: "ls_1" })).toBe(
      "rtsp://live-worker:a%2Fb%40c@h:1/live/ls_1",
    );
  });
});

describe("ingestHostOf", () => {
  const OWN = { host: "mediamtx", port: 8554 };

  it("reads from the ingest server the job names", () => {
    expect(ingestHostOf({ serverId: "eu-2", host: "10.0.0.12", rtspPort: 18_554 }, OWN)).toEqual({
      host: "10.0.0.12",
      port: 18_554,
    });
  });

  it("keeps the worker's RTSP port when the job names only a host", () => {
    expect(ingestHostOf({ serverId: "eu-2", host: "mediamtx-b" }, OWN)).toEqual({ host: "mediamtx-b", port: 8554 });
  });

  it("falls back to the worker's own MediaMTX for a single-server install and for older jobs", () => {
    expect(ingestHostOf({ serverId: "default" }, OWN)).toEqual(OWN);
    expect(ingestHostOf(undefined, OWN)).toEqual(OWN);
  });
});

describe("redactSecret", () => {
  it("hides every occurrence of the secret", () => {
    expect(redactSecret("rtsp://live-worker:s3cret@h/live/x: s3cret refused", "s3cret")).toBe(
      "rtsp://live-worker:***@h/live/x: *** refused",
    );
  });

  it("leaves text alone when there is no secret", () => {
    expect(redactSecret("abc", "")).toBe("abc");
  });
});

const publish = (rendition: string) => `rtsp://live-worker:s3cret@mediamtx:8554/live/ls_1/${rendition}`;

/** The arguments of each output: from after the previous output URL up to its own. */
function outputs(args: string[]): string[][] {
  const groups: string[][] = [];
  let current: string[] = [];
  for (const arg of args.slice(args.indexOf("-i") + 2)) {
    current.push(arg);
    if (arg.startsWith("rtsp://")) {
      groups.push(current);
      current = [];
    }
  }
  return groups;
}

describe("buildLowLatencyLiveArgs", () => {
  const variants = liveVariants({ height: 720, fps: 30, hasAudio: true });

  it("publishes every rendition back into MediaMTX over RTSP on TCP, one output each", () => {
    const args = buildLowLatencyLiveArgs(OPTIONS, variants, true, publish);
    const groups = outputs(args);

    expect(groups.map((group) => group.at(-1))).toEqual([publish("720p"), publish("480p")]);
    for (const group of groups) {
      expect(valueAfter(group, "-f")).toBe("rtsp");
      expect(valueAfter(group, "-rtsp_transport")).toBe("tcp");
      expect(valuesAfter(group, "-map")).toEqual(["0:v:0", "0:a:0"]);
      expect(valueAfter(group, "-c:a:0")).toBe("aac");
    }
    expect(args).not.toContain("hls");
  });

  it("keeps 2 s keyframes in every rendition and turns off the encoder's lookahead", () => {
    const groups = outputs(buildLowLatencyLiveArgs(OPTIONS, variants, true, publish));

    expect(groups.map((group) => valueAfter(group, "-g:v:0"))).toEqual(["60", "60"]);
    expect(groups.map((group) => valueAfter(group, "-filter:v:0"))).toEqual(["scale=-2:720", "scale=-2:480"]);
    expect(groups.map((group) => valueAfter(group, "-tune:v:0"))).toEqual(["zerolatency", "zerolatency"]);
  });

  it("leaves the tune out for hardware encoders, and audio out for a silent input", () => {
    const args = buildLowLatencyLiveArgs({ ...OPTIONS, encoder: "h264_nvenc" }, variants, false, publish);

    expect(args).not.toContain("-tune:v:0");
    expect(valuesAfter(args, "-map")).toEqual(["0:v:0", "0:v:0"]);
  });
});

describe("lowLatencyMaster", () => {
  it("lists the renditions with their nominal bandwidth, for the API to build the LL-HLS master", () => {
    const master = lowLatencyMaster(liveVariants({ height: 720, fps: 30, hasAudio: true }), true);

    expect(master).toBe(
      [
        "#EXTM3U",
        "#EXT-X-VERSION:3",
        "#EXT-X-STREAM-INF:BANDWIDTH=2928000,FRAME-RATE=30",
        "720p.m3u8",
        "#EXT-X-STREAM-INF:BANDWIDTH=1528000,FRAME-RATE=30",
        "480p.m3u8",
        "",
      ].join("\n"),
    );
  });
});

describe("liveRenditionUrl", () => {
  it("publishes to live/<id>/<rendition> with the worker's credentials", () => {
    expect(
      liveRenditionUrl({ host: "mediamtx", port: 8554, readSecret: "a/b", streamId: "ls_1", rendition: "720p" }),
    ).toBe("rtsp://live-worker:a%2Fb@mediamtx:8554/live/ls_1/720p");
  });
});

describe("ingestHlsUrlOf", () => {
  const OWN = { host: "mediamtx", port: 8888 };

  it("reads Low-Latency HLS from the ingest server the job names, at its HLS port", () => {
    expect(ingestHlsUrlOf({ serverId: "eu-2", host: "10.0.0.12", rtspPort: 18_554, hlsPort: 18_888 }, OWN)).toBe(
      "http://10.0.0.12:18888",
    );
    expect(ingestHlsUrlOf({ serverId: "eu-2", host: "mediamtx-b" }, OWN)).toBe("http://mediamtx-b:8888");
  });

  it("uses the worker's own MediaMTX for a job without a host", () => {
    expect(ingestHlsUrlOf({ serverId: "default" }, OWN)).toBe("http://mediamtx:8888");
    expect(ingestHlsUrlOf(undefined, OWN)).toBe("http://mediamtx:8888");
  });
});
