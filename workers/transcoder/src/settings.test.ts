import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** The worker validates its environment when it is first imported, so the module is loaded after the stubs. */
async function loadSettings() {
  return import("./settings");
}

let settings: Awaited<ReturnType<typeof loadSettings>>;

beforeAll(async () => {
  vi.stubEnv("API_URL", "http://api.test");
  vi.stubEnv("TRANSCODER_SECRET", "test-secret");
  vi.stubEnv("TRANSCODE_OUTPUTS", "preview, audio");
  vi.stubEnv("TRANSCODE_MAX_HEIGHT", "2160");
  vi.stubEnv("TRANSCODE_MIN_FREE_MB", "2");
  settings = await loadSettings();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("transcodeLadder (CFGM-01)", () => {
  it("is every standard rung down to 360p when the operator lists none", () => {
    expect(settings.transcodeLadder(undefined).map((rung) => rung.height)).toEqual([2160, 1440, 1080, 720, 480, 360]);
  });

  it("is the operator's own list when set", () => {
    expect(settings.transcodeLadder("720:2000,1080:4500")).toEqual([
      { height: 1080, bitrate: 4500 },
      { height: 720, bitrate: 2000 },
    ]);
  });
});

describe("settingsFromEnv (CFGM-04, CFGM-14, CFGP-22)", () => {
  it("reads the operator's choices and fills in the defaults", () => {
    const resolved = settings.settingsFromEnv();
    expect(resolved.encoding).toMatchObject({
      encoder: "libx264",
      preset: "fast",
      crf: 23,
      audioBitrateKbps: 128,
      segmentSeconds: 6,
      maxHeight: 2160,
      loudnorm: false,
    });
    expect([...resolved.outputs]).toEqual(["preview", "audio"]);
    expect(resolved.posterSeconds).toBeUndefined();
    expect(resolved.source.minFreeBytes).toBe(2 * 1_048_576);
    expect(resolved.limits).toEqual({ stallTimeoutSeconds: 600, timeoutFactor: 10 });
  });
});

describe("withPreset", () => {
  it("keeps the operator's settings for standard, and trades size for quality otherwise", () => {
    const { encoding } = settings.settingsFromEnv();
    expect(settings.withPreset(encoding, "standard")).toEqual(encoding);
    const economy = settings.withPreset(encoding, "economy");
    const high = settings.withPreset(encoding, "high");
    expect(economy.crf).toBeGreaterThan(encoding.crf);
    expect(high.crf).toBeLessThan(encoding.crf);
    expect(economy.ladder[0]?.bitrate).toBeLessThan(encoding.ladder[0]?.bitrate ?? 0);
    expect(high.ladder[0]?.bitrate).toBeGreaterThan(encoding.ladder[0]?.bitrate ?? 0);
  });
});
