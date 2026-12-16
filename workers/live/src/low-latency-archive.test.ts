import { describe, expect, it } from "vitest";

import { archiveIndex, mediaPlaylistsOf, parseMediaPlaylist, segmentsInWindow } from "./low-latency-archive";

const PREFIX = "0a1b2c3d4e5f";

/** MediaMTX's LL media playlist: segments 20 and 21 (only 21 dated), then parts of 22. */
const MEDIA = `#EXTM3U
#EXT-X-VERSION:9
#EXT-X-TARGETDURATION:1
#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES,PART-HOLD-BACK=0.50000
#EXT-X-PART-INF:PART-TARGET=0.20000
#EXT-X-MEDIA-SEQUENCE:20
#EXT-X-MAP:URI="${PREFIX}_video1_init.mp4"
#EXTINF:1.00000,
${PREFIX}_video1_seg20.mp4
#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:21.000Z
#EXT-X-PART:DURATION=0.20000,URI="${PREFIX}_video1_part100.mp4",INDEPENDENT=YES
#EXTINF:1.20000,
${PREFIX}_video1_seg21.mp4
#EXT-X-PART:DURATION=0.20000,URI="${PREFIX}_video1_part106.mp4",INDEPENDENT=YES
#EXT-X-PRELOAD-HINT:TYPE=PART,URI="${PREFIX}_video1_part107.mp4"
`;

describe("mediaPlaylistsOf", () => {
  it("names the video and audio playlists of MediaMTX's multivariant playlist, nothing else", () => {
    const multivariant = `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="audio2",URI="audio2_stream.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=1,AUDIO="audio"
video1_stream.m3u8
../escape.m3u8
`;
    expect(mediaPlaylistsOf(multivariant)).toEqual(["audio2_stream.m3u8", "video1_stream.m3u8"]);
  });
});

describe("parseMediaPlaylist", () => {
  it("reads the init section and the complete segments in MediaMTX's numbering, parts left out", () => {
    expect(parseMediaPlaylist(MEDIA)).toEqual({
      init: `${PREFIX}_video1_init.mp4`,
      segments: [
        { msn: 20, duration: 1, programDateTime: null, uri: `${PREFIX}_video1_seg20.mp4` },
        { msn: 21, duration: 1.2, programDateTime: "2026-12-09T10:00:21.000Z", uri: `${PREFIX}_video1_seg21.mp4` },
      ],
    });
  });

  it("is null without a media sequence or an init section, and skips names that are not MediaMTX's", () => {
    expect(parseMediaPlaylist(MEDIA.replace("#EXT-X-MEDIA-SEQUENCE:20\n", ""))).toBeNull();
    expect(parseMediaPlaylist(MEDIA.replace(/#EXT-X-MAP:.*\n/, ""))).toBeNull();
    expect(parseMediaPlaylist(MEDIA.replace(`${PREFIX}_video1_seg20.mp4`, "../x.mp4"))?.segments).toHaveLength(1);
  });
});

describe("segmentsInWindow", () => {
  const segments = [1, 2, 3, 4].map((msn) => ({ msn, duration: 2, programDateTime: null, uri: `s${String(msn)}` }));

  it("keeps the newest segments that fit in the window", () => {
    expect(segmentsInWindow(segments, 5).map((segment) => segment.msn)).toEqual([3, 4]);
    expect(segmentsInWindow(segments, 60)).toHaveLength(4);
    expect(segmentsInWindow(segments, 1)).toEqual([]);
  });
});

describe("archiveIndex", () => {
  it("writes the window in MediaMTX's numbering, with the init section and the segment times", () => {
    const index = archiveIndex(`${PREFIX}_video1_init.mp4`, [
      { msn: 7, duration: 1, programDateTime: "2026-12-09T10:00:07.000Z", uri: `${PREFIX}_video1_seg7.mp4` },
      { msn: 8, duration: 1.2, programDateTime: null, uri: `${PREFIX}_video1_seg8.mp4` },
    ]);
    expect(index.split("\n")).toEqual([
      "#EXTM3U",
      "#EXT-X-MEDIA-SEQUENCE:7",
      `#EXT-X-MAP:URI="${PREFIX}_video1_init.mp4"`,
      "#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:07.000Z",
      "#EXTINF:1.00000,",
      `${PREFIX}_video1_seg7.mp4`,
      "#EXTINF:1.20000,",
      `${PREFIX}_video1_seg8.mp4`,
      "",
    ]);
  });
});
