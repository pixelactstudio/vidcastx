import { misplacedAssetKey } from "@server/modules/internal/asset-keys";
import { describe, expect, it } from "vitest";

const ORG = "org_a";
const VID = "vid_1";

describe("misplacedAssetKey", () => {
  it("accepts every key the transcoder writes for the video", () => {
    expect(
      misplacedAssetKey(
        {
          playbackKey: `processed/${ORG}/${VID}/master.m3u8`,
          thumbnailKey: `thumbnails/${ORG}/${VID}.jpg`,
          previewKey: `previews/${ORG}/${VID}.webm`,
          audioKey: `audio/${ORG}/${VID}.mp3`,
          storyboardKey: `storyboards/${ORG}/${VID}/storyboard.vtt`,
        },
        ORG,
        VID,
      ),
    ).toBeNull();
  });

  it("accepts a report with no keys (a heartbeat)", () => {
    expect(misplacedAssetKey({}, ORG, VID)).toBeNull();
  });

  it.each([
    ["playbackKey", `processed/org_b/${VID}/master.m3u8`],
    ["playbackKey", `processed/${ORG}/vid_2/master.m3u8`],
    ["playbackKey", `processed/${ORG}/${VID}/../vid_2/master.m3u8`],
    ["playbackKey", `processed/${ORG}/${VID}/`],
    ["playbackKey", `processed/${ORG}/${VID}/a/master.m3u8`],
    ["playbackKey", `raw/${ORG}/${VID}.mp4`],
    ["thumbnailKey", `thumbnails/${ORG}/${VID}2.jpg`],
    ["thumbnailKey", `thumbnails/${ORG}/${VID}.jpg/x`],
    ["thumbnailKey", `thumbnails/${ORG}/${VID}`],
    ["previewKey", `previews/org_b/${VID}.webm`],
    ["audioKey", `audio/${ORG}/${VID}..mp3`],
    ["storyboardKey", `storyboards/${ORG}/${VID}/..`],
  ] as const)("refuses %s %s", (field, key) => {
    expect(misplacedAssetKey({ [field]: key }, ORG, VID)).toBe(field);
  });
});
