import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** The worker validates its environment when it is first imported, so the module is loaded after the stubs. */
async function loadReadiness() {
  return import("./readiness");
}

let readiness: Awaited<ReturnType<typeof loadReadiness>>;

beforeAll(async () => {
  vi.stubEnv("API_URL", "http://api.test");
  vi.stubEnv("TRANSCODER_SECRET", "test-secret");
  readiness = await loadReadiness();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("readinessChecks (TX-33)", () => {
  it("passes with Redis answering, FFmpeg present and room in the scratch directory", async () => {
    const checks = readiness.readinessChecks({ ffmpegAvailable: true, minFreeBytes: 1 });

    expect(await checks()).toEqual({ redis: true, ffmpeg: true, scratch: true });
  });

  it("fails each check on its own: Redis gone, no FFmpeg, a full or missing scratch directory", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const checks = readiness.readinessChecks({
      ffmpegAvailable: false,
      minFreeBytes: Number.MAX_SAFE_INTEGER,
      pingRedis: () => Promise.reject(new Error("Connection is closed.")),
    });
    expect(await checks()).toEqual({ redis: false, ffmpeg: false, scratch: false });

    const missing = readiness.readinessChecks({
      ffmpegAvailable: true,
      minFreeBytes: 1,
      scratchDirectory: path.join(tmpdir(), "no-such-directory-for-readiness"),
    });
    expect((await missing()).scratch).toBe(false);
    vi.restoreAllMocks();
  });
});
