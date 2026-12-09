import {
  composeLowLatencyMaster,
  lowLatencyFileName,
  parseLowLatencyFileName,
  parseMediaMtxMultivariant,
  rewriteLowLatencyMedia,
  spliceArchive,
  withoutDeltaUpdates,
  workerRenditions,
} from "@server/modules/v1/playback/low-latency-playlist";
import { describe, expect, it } from "vitest";

const WITH_AUDIO = `#EXTM3U
#EXT-X-VERSION:9
#EXT-X-INDEPENDENT-SEGMENTS

#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="audio2",AUTOSELECT=YES,DEFAULT=YES,URI="audio2_stream.m3u8"

#EXT-X-STREAM-INF:BANDWIDTH=0,AVERAGE-BANDWIDTH=0,CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=1280x720,AUDIO="audio"
video1_stream.m3u8
`;

const VIDEO_ONLY = `#EXTM3U
#EXT-X-VERSION:9
#EXT-X-INDEPENDENT-SEGMENTS

#EXT-X-STREAM-INF:BANDWIDTH=900000,AVERAGE-BANDWIDTH=800000,CODECS="avc1.64001e",RESOLUTION=854x480
video1_stream.m3u8
`;

describe("parseMediaMtxMultivariant", () => {
  it("reads the variant and its audio rendition", () => {
    expect(parseMediaMtxMultivariant(WITH_AUDIO)).toEqual({
      streamInf:
        '#EXT-X-STREAM-INF:BANDWIDTH=0,AVERAGE-BANDWIDTH=0,CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=1280x720,AUDIO="audio"',
      uri: "video1_stream.m3u8",
      audio: {
        media:
          '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="audio2",AUTOSELECT=YES,DEFAULT=YES,URI="audio2_stream.m3u8"',
        uri: "audio2_stream.m3u8",
      },
    });
    expect(parseMediaMtxMultivariant(VIDEO_ONLY)?.audio).toBeNull();
  });

  it("refuses a playlist without a variant, or one pointing anywhere but a MediaMTX media playlist", () => {
    expect(parseMediaMtxMultivariant("#EXTM3U\n")).toBeNull();
    expect(parseMediaMtxMultivariant("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nhttp://evil/x.m3u8\n")).toBeNull();
  });
});

describe("workerRenditions", () => {
  it("reads the renditions and their nominal bandwidth in order, skipping anything else", () => {
    const master =
      "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2928000\n720p.m3u8\n#EXT-X-STREAM-INF:X=1\n480p.m3u8\n../x.m3u8\n";
    expect(workerRenditions(master)).toEqual([
      { name: "720p", bandwidth: 2_928_000 },
      { name: "480p", bandwidth: null },
    ]);
  });
});

describe("composeLowLatencyMaster", () => {
  it("falls back to the nominal bandwidth before MediaMTX has measured one, and shares the audio", () => {
    const withAudio = parseMediaMtxMultivariant(WITH_AUDIO);
    const videoOnly = parseMediaMtxMultivariant(VIDEO_ONLY);
    if (!withAudio || !videoOnly) throw new Error("fixtures must parse");

    const master = composeLowLatencyMaster([
      { name: "720p", bandwidth: 2_928_000, variant: withAudio },
      { name: "480p", bandwidth: 1_528_000, variant: videoOnly },
    ]);

    expect(master.split("\n")).toEqual([
      "#EXTM3U",
      "#EXT-X-VERSION:9",
      "#EXT-X-INDEPENDENT-SEGMENTS",
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="audio2",AUTOSELECT=YES,DEFAULT=YES,URI="ll/720p/audio2_stream.m3u8"',
      '#EXT-X-STREAM-INF:BANDWIDTH=2928000,CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=1280x720,AUDIO="audio"',
      "ll/720p/video1_stream.m3u8",
      '#EXT-X-STREAM-INF:BANDWIDTH=900000,AVERAGE-BANDWIDTH=800000,CODECS="avc1.64001e",RESOLUTION=854x480,AUDIO="audio"',
      "ll/480p/video1_stream.m3u8",
      "",
    ]);
  });
});

describe("low-latency file names", () => {
  it("round-trips a MediaMTX file through its playback name", () => {
    expect(lowLatencyFileName("720p", "1a2b3c4d5e6f_video1_part61.mp4")).toBe("720p-1a2b3c4d5e6f_video1_part61.mp4");
    expect(parseLowLatencyFileName("720p-1a2b3c4d5e6f_video1_part61.mp4")).toEqual({
      rendition: "720p",
      file: "1a2b3c4d5e6f_video1_part61.mp4",
    });
    expect(parseLowLatencyFileName("source-1a2b3c4d5e6f_audio2_init.mp4")?.rendition).toBe("source");
  });

  it("refuses anything that is not one of MediaMTX's files", () => {
    for (const file of ["video1_stream.m3u8", "x_video1_part1.mp4", "1a2b_video1_part1.ts", "../1a_v_seg1.mp4"]) {
      expect(lowLatencyFileName("720p", file)).toBeNull();
    }
    expect(lowLatencyFileName("720P", "1a2b_video1_seg1.mp4")).toBeNull();
    expect(parseLowLatencyFileName("lss_1_720p_00001.ts")).toBeNull();
  });

  it("rewrites only MediaMTX's files in a media playlist", () => {
    const playlist = '#EXT-X-MAP:URI="1a_video1_init.mp4"\n#EXTINF:2,\n1a_video1_seg3.mp4\ngap.mp4\n';
    expect(rewriteLowLatencyMedia(playlist, "480p", (name) => `https://x/${name}`)).toBe(
      '#EXT-X-MAP:URI="https://x/480p-1a_video1_init.mp4"\n#EXTINF:2,\nhttps://x/480p-1a_video1_seg3.mp4\ngap.mp4\n',
    );
  });
});

/** MediaMTX's LL media playlist: segments 20 and 21, then parts of 22 at the edge. */
const EDGE = [
  "#EXTM3U",
  "#EXT-X-VERSION:9",
  "#EXT-X-TARGETDURATION:1",
  "#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES,CAN-SKIP-UNTIL=6,PART-HOLD-BACK=0.50000",
  "#EXT-X-PART-INF:PART-TARGET=0.20000",
  "#EXT-X-MEDIA-SEQUENCE:20",
  '#EXT-X-MAP:URI="0a1b_video1_init.mp4"',
  "#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:20.000Z",
  "#EXTINF:1.00000,",
  "0a1b_video1_seg20.mp4",
  '#EXT-X-PART:DURATION=0.20000,URI="0a1b_video1_part100.mp4",INDEPENDENT=YES',
  "#EXTINF:1.00000,",
  "0a1b_video1_seg21.mp4",
  '#EXT-X-PART:DURATION=0.20000,URI="0a1b_video1_part105.mp4",INDEPENDENT=YES',
  '#EXT-X-PRELOAD-HINT:TYPE=PART,URI="0a1b_video1_part106.mp4"',
  "",
].join("\n");

/** The worker's index of the DVR window: segments 16 to 21 (21 overlaps MediaMTX's). */
function index(init = "0a1b_video1_init.mp4", first = 16, last = 21): string {
  const lines = ["#EXTM3U", `#EXT-X-MEDIA-SEQUENCE:${String(first)}`, `#EXT-X-MAP:URI="${init}"`];
  for (let msn = first; msn <= last; msn++) {
    lines.push(
      `#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:${String(msn)}.000Z`,
      "#EXTINF:1.00000,",
      `0a1b_video1_seg${String(msn)}.mp4`,
    );
  }
  return `${lines.join("\n")}\n`;
}

describe("spliceArchive", () => {
  it("lists the worker's copies right before MediaMTX's segments, renumbered from the oldest", () => {
    const spliced = spliceArchive(EDGE, index(), 30);
    const lines = spliced.split("\n");
    expect(lines).toContain("#EXT-X-MEDIA-SEQUENCE:16");
    const segments = lines.filter((line) => line.endsWith(".mp4") && !line.startsWith("#"));
    expect(segments).toEqual([16, 17, 18, 19, 20, 21].map((msn) => `0a1b_video1_seg${String(msn)}.mp4`));
    // The header (with the init section) stays in front, and the edge keeps its parts and preload hint.
    expect(lines.indexOf('#EXT-X-MAP:URI="0a1b_video1_init.mp4"')).toBeLessThan(lines.indexOf("0a1b_video1_seg16.mp4"));
    expect(lines.indexOf("#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:16.000Z")).toBe(
      lines.indexOf("0a1b_video1_seg16.mp4") - 2,
    );
    expect(spliced).toContain('#EXT-X-PRELOAD-HINT:TYPE=PART,URI="0a1b_video1_part106.mp4"');
    expect(spliced.match(/0a1b_video1_seg21\.mp4/g)).toHaveLength(1);
  });

  it("keeps the whole list within the DVR window", () => {
    // MediaMTX has 2 s; a 5 s window leaves room for 3 of the worker's segments.
    const lines = spliceArchive(EDGE, index(), 5).split("\n");
    expect(lines).toContain("#EXT-X-MEDIA-SEQUENCE:17");
    expect(lines.filter((line) => line.startsWith("0a1b_video1_seg"))).toHaveLength(5);
  });

  it("leaves MediaMTX's playlist alone when the copy is of another muxer, has a gap or is empty", () => {
    expect(spliceArchive(EDGE, index("ffff_video1_init.mp4"), 30)).toBe(EDGE);
    expect(spliceArchive(EDGE, index(undefined, 10, 17), 30)).toBe(EDGE);
    expect(spliceArchive(EDGE, "#EXTM3U\n", 30)).toBe(EDGE);
    expect(spliceArchive(EDGE, index(), 2)).toBe(EDGE);
  });

  it("does not splice into a delta update", () => {
    const delta = EDGE.replace(
      "#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:20.000Z\n",
      "#EXT-X-SKIP:SKIPPED-SEGMENTS=1\n",
    );
    expect(spliceArchive(delta, index(), 30)).toBe(delta);
  });
});

describe("withoutDeltaUpdates", () => {
  it("drops CAN-SKIP-UNTIL and keeps the rest of the server control", () => {
    expect(withoutDeltaUpdates(EDGE)).toContain("#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES,PART-HOLD-BACK=0.50000\n");
  });
});
