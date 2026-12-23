import type { ImageSource } from "@server/modules/v1/media/images";
import type { OrgDefaults } from "@server/modules/v1/organization-settings/service";
import { planImage } from "@server/modules/v1/media/images";
import { isFileIn } from "@server/modules/v1/media/keys";
import { staticRenditionNamesFor, transcodeOutputFor } from "@server/modules/v1/media/options";
import { misplacedMediaKey } from "@server/modules/v1/media/reports";
import { clipRange } from "@server/modules/v1/media/service";
import { addAudioRenditions } from "@server/modules/v1/playback/playlist";
import { downloadTitle } from "@server/modules/v1/playback/service";
import { describe, expect, it } from "vitest";

const MEDIA_DEFAULTS: OrgDefaults["media"] = {
  mp4Support: "none",
  maxResolution: null,
  encodingPreset: "standard",
  codecs: [],
  encrypt: false,
};
const UNSET = { mp4Support: null, maxResolution: null, encodingPreset: null, posterTime: null };

describe("the downloads of an mp4Support (MKT-07)", () => {
  it("are none, both, or the audio alone", () => {
    expect(staticRenditionNamesFor("none")).toEqual([]);
    expect(staticRenditionNamesFor("capped-1080p")).toEqual(["highest.mp4", "audio.m4a"]);
    expect(staticRenditionNamesFor("video-only")).toEqual(["highest.mp4"]);
    expect(staticRenditionNamesFor("audio-only")).toEqual(["audio.m4a"]);
  });
});

describe("transcodeOutputFor", () => {
  it("adds nothing for a video and organization nobody configured", () => {
    expect(transcodeOutputFor(UNSET, MEDIA_DEFAULTS)).toEqual({});
  });

  it("takes the organization's defaults, and the video's own settings over them", () => {
    const media: OrgDefaults["media"] = {
      mp4Support: "audio-only",
      maxResolution: 1440,
      encodingPreset: "high",
      codecs: ["hevc"],
      encrypt: true,
    };

    expect(transcodeOutputFor(UNSET, media)).toEqual({
      maxHeight: 1440,
      preset: "high",
      codecs: ["hevc"],
      staticRenditions: ["audio.m4a"],
      encrypt: true,
    });
    expect(
      transcodeOutputFor(
        { mp4Support: "none", maxResolution: 720, encodingPreset: "standard", posterTime: 4.5 },
        media,
      ),
    ).toEqual({
      maxHeight: 720,
      codecs: ["hevc"],
      encrypt: true,
      posterSeconds: 4.5,
    });
  });
});

describe("clipRange (MKT-28)", () => {
  it("keeps a range inside the video", () => {
    expect(clipRange({ start: 2, end: 8 }, 30)).toEqual({ ok: true, start: 2, end: 8 });
  });

  it("ends at the end of the video, and takes any end when the length is unknown", () => {
    expect(clipRange({ start: 20, end: 90 }, 30)).toEqual({ ok: true, start: 20, end: 30 });
    expect(clipRange({ start: 20, end: 90 }, null)).toEqual({ ok: true, start: 20, end: 90 });
  });

  it("refuses a clip under a second, or one starting past the end", () => {
    expect(clipRange({ start: 5, end: 5.5 }, 30).ok).toBe(false);
    expect(clipRange({ start: 8, end: 2 }, 30).ok).toBe(false);
    expect(clipRange({ start: 30, end: 40 }, 30).ok).toBe(false);
  });
});

describe("misplacedMediaKey", () => {
  const track = {
    index: 1,
    language: null,
    name: "Track 2",
    role: "alternate",
    channels: 2,
    isDefault: false,
  } as const;

  it("accepts audio playlists in the ladder and downloads under their own name", () => {
    expect(
      misplacedMediaKey(
        {
          audioTracks: [{ ...track, playlistKey: "processed/org_a/vid_a/audio1_playlist.m3u8" }],
          staticRenditions: [{ name: "audio.m4a", status: "ready", key: "downloads/org_a/vid_a/audio.m4a" }],
        },
        "org_a",
        "vid_a",
      ),
    ).toBeNull();
  });

  it("names the first field with a key outside the video's folders", () => {
    expect(
      misplacedMediaKey(
        { audioTracks: [{ ...track, playlistKey: "processed/org_a/vid_b/audio1_playlist.m3u8" }] },
        "org_a",
        "vid_a",
      ),
    ).toBe("audioTracks");
    expect(
      misplacedMediaKey(
        { staticRenditions: [{ name: "audio.m4a", status: "ready", key: "downloads/org_a/vid_a/highest.mp4" }] },
        "org_a",
        "vid_a",
      ),
    ).toBe("staticRenditions");
  });
});

describe("isFileIn", () => {
  it("is a plain file name right inside the folder", () => {
    expect(isFileIn("downloads/org/vid/a.mp4", "downloads/org/vid/")).toBe(true);
    expect(isFileIn("downloads/org/vid/sub/a.mp4", "downloads/org/vid/")).toBe(false);
    expect(isFileIn("downloads/org/vid/../x", "downloads/org/vid/")).toBe(false);
    expect(isFileIn("downloads/org/other/a.mp4", "downloads/org/vid/")).toBe(false);
  });
});

describe("downloadTitle", () => {
  it("strips what a file name cannot hold, and names an empty title", () => {
    expect(downloadTitle('My "talk": part 1/2')).toBe("My  talk   part 1 2");
    expect(downloadTitle("  ")).toBe("video");
    expect(downloadTitle("x".repeat(150))).toHaveLength(100);
  });
});

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=842x480
480p_playlist.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
360p_playlist.m3u8
`;

describe("addAudioRenditions (TX-30, MKT-09)", () => {
  const main = { name: "English", language: "en", uri: null, default: true, describesVideo: false };
  const description = {
    name: 'Audio "described"',
    language: "en",
    uri: "https://api.test/ad.m3u8",
    default: false,
    describesVideo: true,
  };

  it("leaves a playlist with one track, or no variants, as it is", () => {
    expect(addAudioRenditions(MASTER, [main])).toBe(MASTER);
    expect(addAudioRenditions("#EXTM3U\n", [main, description])).toBe("#EXTM3U\n");
  });

  it("lists the tracks before the first variant and points every variant at their group", () => {
    const lines = addAudioRenditions(MASTER, [main, description]).split("\n");

    expect(lines[2]).toBe(
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES',
    );
    expect(lines[3]).toBe(
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Audio 'described'",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=NO,CHARACTERISTICS="public.accessibility.describes-video",URI="https://api.test/ad.m3u8"`,
    );
    expect(
      lines.filter((line) => line.startsWith("#EXT-X-STREAM-INF:")).every((line) => line.endsWith(',AUDIO="aud"')),
    ).toBe(true);
  });
});

describe("planImage (API-24)", () => {
  const source: ImageSource = {
    orgId: "org_a",
    storageId: "vid_a",
    duration: 20,
    hasVideo: true,
    encrypted: false,
    sourceKey: "raw/org_a/vid_a.mp4",
    playlistKey: "processed/org_a/vid_a/master.m3u8",
    playlistVersion: "v1",
  };

  it("renders a still from the ladder, at a tenth of a second inside the video", () => {
    const plan = planImage(source, { kind: "still", format: "png", time: 99, width: 320 });

    expect(plan).toMatchObject({
      ok: true,
      contentType: "image/png",
      job: { kind: "still", time: 19.9, width: 320, fit: "contain", sourceKey: null },
    });
    if (!plan.ok) return;
    expect(plan.job.outputKey).toBe(`images/org_a/vid_a/${plan.hash}.png`);
  });

  it("names the same file for the same request, and another one after a new transcode", () => {
    const request = { kind: "still", format: "jpg", time: 3.04 } as const;
    const first = planImage(source, request);
    const same = planImage(source, { ...request, time: 3 });
    const retranscoded = planImage({ ...source, playlistVersion: "v2" }, request);

    expect(first.ok && same.ok && first.hash === same.hash).toBe(true);
    expect(first.ok && retranscoded.ok && first.hash !== retranscoded.hash).toBe(true);
  });

  it("clamps an animated range to ten seconds and the video's end", () => {
    expect(planImage(source, { kind: "animated", format: "gif", start: 2 })).toMatchObject({
      job: { kind: "animated", time: 2, end: 7, fps: 15 },
    });
    expect(planImage(source, { kind: "animated", format: "gif", start: 15, end: 40 })).toMatchObject({
      job: { time: 15, end: 20 },
    });
    expect(planImage(source, { kind: "animated", format: "webp", start: 19.9 })).toMatchObject({
      ok: false,
      code: 400,
    });
  });

  it("uses the source of an encrypted video, and refuses one without it", () => {
    expect(planImage({ ...source, encrypted: true }, { kind: "still", format: "jpg", time: 1 })).toMatchObject({
      job: { sourceKey: "raw/org_a/vid_a.mp4" },
    });
    expect(
      planImage({ ...source, encrypted: true, sourceKey: null }, { kind: "still", format: "jpg", time: 1 }),
    ).toMatchObject({ ok: false, code: 409 });
  });

  it("has nothing to render for an audio-only video, or one without renditions", () => {
    const still = { kind: "still", format: "jpg", time: 1 } as const;
    expect(planImage({ ...source, hasVideo: false }, still)).toMatchObject({ ok: false, code: 404 });
    expect(planImage({ ...source, playlistKey: undefined }, still)).toMatchObject({ ok: false, code: 404 });
  });
});
