import {
  composeLowLatencyMaster,
  lowLatencyFileName,
  parseLowLatencyFileName,
  parseMediaMtxMultivariant,
  rewriteLowLatencyMedia,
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
