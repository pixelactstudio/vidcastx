import { addSubtitleRenditions, subtitleMediaPlaylist } from "@server/modules/v1/playback/playlist";
import { describe, expect, it } from "vitest";

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"
https://api.test/0_playlist.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"
https://api.test/1_playlist.m3u8
`;

const TRACK = { language: "en", name: "English", uri: "https://api.test/subtitles/en.m3u8?token=abc" };
const SPANISH = { language: "es", name: "Spanish", uri: "https://api.test/subtitles/es.m3u8?token=abc" };

describe("addSubtitleRenditions", () => {
  it("declares the subtitles rendition before the first variant and links every variant to it", () => {
    expect(addSubtitleRenditions(MASTER, [TRACK])).toBe(`#EXTM3U
#EXT-X-VERSION:3
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="https://api.test/subtitles/en.m3u8?token=abc"
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",SUBTITLES="subs"
https://api.test/0_playlist.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",SUBTITLES="subs"
https://api.test/1_playlist.m3u8
`);
  });

  it("declares one rendition per track, in order, in the same group", () => {
    expect(addSubtitleRenditions(MASTER, [TRACK, SPANISH])).toBe(`#EXTM3U
#EXT-X-VERSION:3
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="https://api.test/subtitles/en.m3u8?token=abc"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Spanish",LANGUAGE="es",DEFAULT=NO,AUTOSELECT=YES,URI="https://api.test/subtitles/es.m3u8?token=abc"
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",SUBTITLES="subs"
https://api.test/0_playlist.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",SUBTITLES="subs"
https://api.test/1_playlist.m3u8
`);
  });

  it("leaves the playlist unchanged without tracks", () => {
    expect(addSubtitleRenditions(MASTER, [])).toBe(MASTER);
  });

  it("keeps quotes out of the rendition name", () => {
    const master = addSubtitleRenditions(MASTER, [{ ...TRACK, name: 'Say "hi"' }]);

    expect(master).toContain(`NAME="Say 'hi'"`);
  });

  it("leaves a playlist with no variants unchanged", () => {
    const media = "#EXTM3U\n#EXTINF:6,\nseg.ts\n#EXT-X-ENDLIST\n";

    expect(addSubtitleRenditions(media, [TRACK])).toBe(media);
  });
});

describe("caption track settings in the master playlist (CFGO-05)", () => {
  it("writes DEFAULT, FORCED and the SDH characteristics", () => {
    const master = addSubtitleRenditions(MASTER, [
      { ...TRACK, default: true, kind: "captions" },
      { ...SPANISH, forced: true },
    ]);
    expect(master).toContain(
      '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,CHARACTERISTICS="public.accessibility.transcribes-spoken-dialog,public.accessibility.describes-music-and-sound",URI="https://api.test/subtitles/en.m3u8?token=abc"',
    );
    expect(master).toContain(
      '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Spanish",LANGUAGE="es",DEFAULT=NO,AUTOSELECT=YES,FORCED=YES,URI="https://api.test/subtitles/es.m3u8?token=abc"',
    );
  });
});

describe("subtitleMediaPlaylist", () => {
  it("serves the whole WebVTT file as one segment spanning the video", () => {
    expect(subtitleMediaPlaylist("https://storage.test/captions/en.vtt?signed=1", 125.4)).toBe(`#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:126
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:125.400,
https://storage.test/captions/en.vtt?signed=1
#EXT-X-ENDLIST
`);
  });

  it("still yields a valid playlist when the duration is unknown", () => {
    expect(subtitleMediaPlaylist("https://s/x.vtt", 0)).toContain("#EXT-X-TARGETDURATION:1\n");
  });
});
