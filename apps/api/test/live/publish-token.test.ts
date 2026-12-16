import { signPublishToken, verifyPublishToken } from "@server/live/publish-token";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { describe, expect, it } from "vitest";

const STREAM = "ls_V1StGXR8Z5jdHi6BmyT2a";
const HASH = "a".repeat(64);

describe("publish tokens", () => {
  it("verifies a fresh token for its stream and key", async () => {
    const { token, expiresAt } = await signPublishToken(STREAM, HASH, 300);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 290 * 1000);
    expect(await verifyPublishToken(token, STREAM, HASH)).toBe(true);
  });

  it("rejects a token for another stream, or minted before the key changed", async () => {
    const { token } = await signPublishToken(STREAM, HASH, 300);
    expect(await verifyPublishToken(token, "ls_000000000000000000000", HASH)).toBe(false);
    expect(await verifyPublishToken(token, STREAM, "b".repeat(64))).toBe(false);
  });

  it("rejects an expired token", async () => {
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const { token } = await signPublishToken(STREAM, HASH, 60, tenMinutesAgo);
    expect(await verifyPublishToken(token, STREAM, HASH)).toBe(false);
  });

  it("rejects playback tokens, garbage and tampered tokens", async () => {
    const { token } = await signPublishToken(STREAM, HASH, 300);
    const playback = await signPlaybackToken(STREAM, 300);
    expect(await verifyPublishToken(playback.token, STREAM, HASH)).toBe(false);
    expect(await verifyPublishToken("not-a-jwt", STREAM, HASH)).toBe(false);
    expect(await verifyPublishToken(`${token.slice(0, -2)}xx`, STREAM, HASH)).toBe(false);
  });

  it("never carries the key hash", async () => {
    const { token } = await signPublishToken(STREAM, HASH, 300);
    const payload = Buffer.from(token.split(".")[1] ?? "", "base64url").toString();
    expect(payload).not.toContain(HASH.slice(0, 16));
  });
});
