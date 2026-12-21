import { describe, expect, it } from "vitest";

import { buildStreamVariants, STANDARD_RUNGS } from "@vidcastx/worker-kit/ffmpeg/variants";

import { mergeMasters, planPasses, weighPasses } from "./early-playback";

const ladder = buildStreamVariants(1080, 25, { ladder: STANDARD_RUNGS.filter((rung) => rung.height >= 360) });
const names = (passes: ReturnType<typeof planPasses>) => passes.map((pass) => pass.map((variant) => variant.name));

describe("early playback", () => {
  it("encodes 720p first, then the rest of the ladder", () => {
    expect(names(planPasses(ladder, 600, 60))).toEqual([["720p"], ["1080p", "480p", "360p"]]);
  });

  it("keeps one run for a short video and for a single rendition", () => {
    expect(names(planPasses(ladder, 30, 60))).toEqual([["1080p", "720p", "480p", "360p"]]);
    expect(names(planPasses(ladder.slice(-1), 600, 60))).toEqual([["360p"]]);
  });

  it("weighs the runs by the pixels they write", () => {
    const passes = weighPasses(planPasses(ladder, 600, 60));
    expect(passes.map((pass) => pass.names)).toEqual([["720p"], ["1080p", "480p", "360p"]]);
    expect(passes.reduce((sum, pass) => sum + pass.share, 0)).toBeCloseTo(1);
    expect(passes[0]?.share).toBeLessThan(passes[1]?.share ?? 0);
  });

  it("merges the master playlists in ladder order, tallest first", () => {
    const early = "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-STREAM-INF:BANDWIDTH=2\n720p_playlist.m3u8\n";
    const rest =
      "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-STREAM-INF:BANDWIDTH=3\n1080p_playlist.m3u8\n\n#EXT-X-STREAM-INF:BANDWIDTH=1\n480p_playlist.m3u8\n";
    expect(mergeMasters([early, rest], ladder)).toBe(
      [
        "#EXTM3U",
        "#EXT-X-VERSION:3",
        "#EXT-X-STREAM-INF:BANDWIDTH=3",
        "1080p_playlist.m3u8",
        "#EXT-X-STREAM-INF:BANDWIDTH=2",
        "720p_playlist.m3u8",
        "#EXT-X-STREAM-INF:BANDWIDTH=1",
        "480p_playlist.m3u8",
        "",
      ].join("\n"),
    );
  });
});
