import {
  isRenditionPlaylistName,
  playlistUris,
  resolvePlaylistKey,
  rewritePlaylistUris,
} from "@server/modules/v1/playback/playlist";
import { describe, expect, it } from "bun:test";

// Shapes produced by the transcoder's `ffmpeg -master_pl_name master.m3u8 … %v_playlist.m3u8`.
const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"
0_playlist.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"
1_playlist.m3u8
`;

const MEDIA = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:6.000000,
0_segment000.ts
#EXTINF:4.120000,
0_segment001.ts
#EXT-X-ENDLIST
`;

describe("playlistUris", () => {
  it("lists the URI lines of a master playlist", () => {
    expect(playlistUris(MASTER)).toEqual(["0_playlist.m3u8", "1_playlist.m3u8"]);
  });

  it("lists segment URIs and URI attributes of a media playlist", () => {
    const withMap = MEDIA.replace("#EXT-X-PLAYLIST-TYPE:VOD", '#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-MAP:URI="init.mp4"');
    expect(playlistUris(withMap)).toEqual(["init.mp4", "0_segment000.ts", "0_segment001.ts"]);
  });
});

describe("rewritePlaylistUris", () => {
  it("replaces every URI line and keeps tags, blank lines and order", () => {
    const out = rewritePlaylistUris(MEDIA, (uri) => `https://cdn.test/${uri}?sig=x`);
    expect(out).toBe(`#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:6.000000,
https://cdn.test/0_segment000.ts?sig=x
#EXTINF:4.120000,
https://cdn.test/0_segment001.ts?sig=x
#EXT-X-ENDLIST
`);
  });

  it("rewrites URI attributes inside tags", () => {
    const out = rewritePlaylistUris('#EXT-X-MAP:URI="init.mp4",BYTERANGE="100@0"\n', (uri) => `/x/${uri}`);
    expect(out).toBe('#EXT-X-MAP:URI="/x/init.mp4",BYTERANGE="100@0"\n');
  });

  it("leaves a URI untouched when the rewriter returns null", () => {
    const out = rewritePlaylistUris("#EXTINF:6,\nhttps://elsewhere.test/a.ts\n", () => null);
    expect(out).toBe("#EXTINF:6,\nhttps://elsewhere.test/a.ts\n");
  });

  it("handles CRLF line endings", () => {
    const out = rewritePlaylistUris("#EXTM3U\r\n#EXTINF:6,\r\na.ts\r\n", (uri) => `b/${uri}`);
    expect(out).toBe("#EXTM3U\r\n#EXTINF:6,\r\nb/a.ts\r\n");
  });
});

describe("resolvePlaylistKey", () => {
  const dir = "processed/org_1/vid_1";

  it("resolves a relative URI against the playlist's directory", () => {
    expect(resolvePlaylistKey(dir, "0_segment000.ts")).toBe("processed/org_1/vid_1/0_segment000.ts");
    expect(resolvePlaylistKey(dir, "720p/seg1.ts")).toBe("processed/org_1/vid_1/720p/seg1.ts");
  });

  it("refuses absolute URLs, absolute paths and parent traversal", () => {
    expect(resolvePlaylistKey(dir, "https://evil.test/a.ts")).toBeNull();
    expect(resolvePlaylistKey(dir, "/etc/passwd")).toBeNull();
    expect(resolvePlaylistKey(dir, "../vid_2/0_segment000.ts")).toBeNull();
    expect(resolvePlaylistKey(dir, "a/../../b.ts")).toBeNull();
    expect(resolvePlaylistKey(dir, "")).toBeNull();
  });
});

describe("isRenditionPlaylistName", () => {
  it("accepts the transcoder's variant playlist names", () => {
    expect(isRenditionPlaylistName("0_playlist.m3u8")).toBe(true);
    expect(isRenditionPlaylistName("audio-en.m3u8")).toBe(true);
  });

  it("rejects the master, paths and other extensions", () => {
    expect(isRenditionPlaylistName("master.m3u8")).toBe(false);
    expect(isRenditionPlaylistName("../x.m3u8")).toBe(false);
    expect(isRenditionPlaylistName("a/b.m3u8")).toBe(false);
    expect(isRenditionPlaylistName("0_segment000.ts")).toBe(false);
  });
});
