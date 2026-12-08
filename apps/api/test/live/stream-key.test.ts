import { createHash } from "node:crypto";
import { generateStreamKey, hashStreamSecret, parseStreamKey, verifyStreamSecret } from "@server/live/stream-key";
import { describe, expect, it } from "vitest";

const STREAM_ID = "ls_V1StGXR8Z5jdHi6BmyT2a";
// A made-up secret of the right shape (32 letters and digits).
const SECRET = `${"Ab3".repeat(10)}Zz`;

describe("generateStreamKey", () => {
  it("is the stream ID, an underscore and a 32-character alphanumeric secret", () => {
    const { streamKey } = generateStreamKey(STREAM_ID);
    expect(streamKey).toMatch(/^ls_V1StGXR8Z5jdHi6BmyT2a_[0-9A-Za-z]{32}$/);
  });

  it("stores the SHA-256 of the secret, never the key", () => {
    const { streamKey, hash } = generateStreamKey(STREAM_ID);
    const secret = streamKey.slice(STREAM_ID.length + 1);
    expect(hash).toBe(createHash("sha256").update(secret).digest("hex"));
    expect(hash).not.toContain(secret);
  });

  it("makes a different key every time", () => {
    const keys = new Set(Array.from({ length: 50 }, () => generateStreamKey(STREAM_ID).streamKey));
    expect(keys.size).toBe(50);
  });

  it("refuses an ID that is not a live stream's", () => {
    expect(() => generateStreamKey("vid_V1StGXR8Z5jdHi6BmyT2a")).toThrow(TypeError);
  });
});

describe("parseStreamKey", () => {
  it("splits a key into its stream ID and secret", () => {
    expect(parseStreamKey(`${STREAM_ID}_${SECRET}`)).toEqual({ liveStreamId: STREAM_ID, secret: SECRET });
  });

  it.each([
    "",
    STREAM_ID,
    `${STREAM_ID}_`,
    `${STREAM_ID}_${SECRET}x`,
    `${STREAM_ID}_${SECRET.slice(1)}`,
    `${STREAM_ID}-${SECRET}`,
    `ls_short_${SECRET}`,
    `${STREAM_ID}_${SECRET.slice(1)}-`,
    `vid_V1StGXR8Z5jdHi6BmyT2a_${SECRET}`,
    ` ${STREAM_ID}_${SECRET}`,
  ])("rejects %p", (key) => {
    expect(parseStreamKey(key)).toBeNull();
  });
});

describe("verifyStreamSecret", () => {
  const hash = createHash("sha256").update(SECRET).digest("hex");

  it("accepts the secret whose hash is stored", () => {
    expect(verifyStreamSecret(SECRET, hash)).toBe(true);
    expect(hashStreamSecret(SECRET)).toBe(hash);
  });

  it("refuses another secret", () => {
    expect(verifyStreamSecret("A".repeat(32), hash)).toBe(false);
  });

  it("refuses a secret of the wrong shape without hashing it", () => {
    expect(verifyStreamSecret(`${SECRET}?`, hash)).toBe(false);
    expect(verifyStreamSecret("", hash)).toBe(false);
  });

  it("refuses when the stored hash is malformed", () => {
    expect(verifyStreamSecret(SECRET, "not-hex")).toBe(false);
  });

  it("round-trips a generated key", () => {
    const { streamKey, hash: stored } = generateStreamKey(STREAM_ID);
    const parsed = parseStreamKey(streamKey);
    expect(parsed?.liveStreamId).toBe(STREAM_ID);
    expect(verifyStreamSecret(parsed?.secret ?? "", stored)).toBe(true);
  });
});
