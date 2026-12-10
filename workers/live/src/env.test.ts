import { afterEach, describe, expect, it, vi } from "vitest";

/** Import a fresh copy of `env.ts` under the current stubs. */
async function loadEnv() {
  vi.resetModules();
  const { env } = await import("./env");
  return env;
}

const REQUIRED = {
  API_URL: "http://api.test",
  LIVE_WORKER_SECRET: "test-secret",
  LIVE_READ_SECRET: "read-secret",
  MEDIAMTX_HOST: "mediamtx",
};

function stub(values: Record<string, string>): void {
  for (const [key, value] of Object.entries({ ...REQUIRED, ...values })) vi.stubEnv(key, value);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the live worker's environment (CFGM-16, CFGP-22)", () => {
  it("defaults the client ID and the encoder", async () => {
    stub({});
    const env = await loadEnv();
    expect(env.LIVE_WORKER_ID).toBe("worker-live");
    expect(env.HW_ENCODER).toBe("libx264");
  });

  it("takes a supported hardware encoder", async () => {
    stub({ HW_ENCODER: "h264_nvenc" });
    const env = await loadEnv();
    expect(env.HW_ENCODER).toBe("h264_nvenc");
  });

  it.each([
    ["LIVE_WORKER_ID", "my-live-worker"],
    ["HW_ENCODER", "x264"],
  ])("refuses %s=%s at start-up", async (key, value) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stub({ [key]: value });
    await expect(loadEnv()).rejects.toThrow();
  });
});
