import { addSubtitleRendition, subtitleMediaPlaylist } from "@server/modules/v1/playback/playlist";
import { describe, expect, it } from "bun:test";

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"
https://api.test/0_playlist.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"
https://api.test/1_playlist.m3u8
`;

const TRACK = { language: "en", name: "English", uri: "https://api.test/subtitles/en.m3u8?token=abc" };

describe("addSubtitleRendition", () => {
  it("declares the subtitles rendition before the first variant and links every variant to it", () => {
    expect(addSubtitleRendition(MASTER, TRACK)).toBe(`#EXTM3U
#EXT-X-VERSION:3
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="https://api.test/subtitles/en.m3u8?token=abc"
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",SUBTITLES="subs"
https://api.test/0_playlist.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",SUBTITLES="subs"
https://api.test/1_playlist.m3u8
`);
  });

  it("keeps quotes out of the rendition name", () => {
    const master = addSubtitleRendition(MASTER, { ...TRACK, name: 'Say "hi"' });

    expect(master).toContain(`NAME="Say 'hi'"`);
  });

  it("leaves a playlist with no variants unchanged", () => {
    const media = "#EXTM3U\n#EXTINF:6,\nseg.ts\n#EXT-X-ENDLIST\n";

    expect(addSubtitleRendition(media, TRACK)).toBe(media);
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
