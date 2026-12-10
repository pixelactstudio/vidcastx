import { afterEach, describe, expect, it, vi } from "vitest";

/** Import a fresh copy of `env.ts` under the current stubs. */
async function loadEnv() {
  vi.resetModules();
  const { env } = await import("./env");
  return env;
}

const REQUIRED = { API_URL: "http://api.test", TRANSCODER_SECRET: "test-secret" };

function stub(values: Record<string, string>): void {
  for (const [key, value] of Object.entries({ ...REQUIRED, ...values })) vi.stubEnv(key, value);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the transcoder's environment (CFGM-16, CFGP-22)", () => {
  it("needs only the API URL and the secret", async () => {
    stub({});
    const env = await loadEnv();
    expect(env.TRANSCODER_ID).toBe("worker-transcoder");
    expect(env.HW_ENCODER).toBe("libx264");
    expect(env.TRANSCODE_OUTPUTS).toEqual(["preview", "storyboard", "audio"]);
  });

  it.each([
    ["API_URL", "not a url"],
    ["TRANSCODER_ID", "my-transcoder"],
    ["HW_ENCODER", "x264"],
    ["TRANSCODE_LADDER", "1080p"],
    ["TRANSCODE_SEGMENT_SECONDS", "5"],
    ["TRANSCODE_OUTPUTS", "preview,thumbnails"],
    ["TRANSCODE_MAX_HEIGHT", "1000"],
  ])("refuses %s=%s at start-up", async (key, value) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stub({ [key]: value });
    await expect(loadEnv()).rejects.toThrow();
  });

  it("treats an empty value from docker compose as unset", async () => {
    stub({ TRANSCODE_LADDER: "", TRANSCODE_POSTER_SECONDS: "" });
    const env = await loadEnv();
    expect(env.TRANSCODE_LADDER).toBeUndefined();
    expect(env.TRANSCODE_POSTER_SECONDS).toBeUndefined();
  });
});
