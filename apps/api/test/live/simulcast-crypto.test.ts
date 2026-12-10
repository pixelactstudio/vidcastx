import { randomBytes } from "node:crypto";
import {
  decryptStreamKey,
  decryptStreamKeyWithAny,
  encryptStreamKey,
  parseEncryptionKey,
  StreamKeyDecryptionError,
  streamKeyHint,
} from "@server/live/simulcast-crypto";
import { describe, expect, it } from "vitest";

const KEY_HEX = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";
const KEY = parseEncryptionKey(KEY_HEX);
const TARGET = "sct_V1StGXR8Z5jdHi6BmyT2a";
// A made-up key in YouTube's shape.
const STREAM_KEY = "abcd-efgh-ijkl-mnop-qrst";

/** Flip one bit of the base64url part at `index` of a stored value. */
function tamper(stored: string, index: number): string {
  const parts = stored.split(".");
  const bytes = Buffer.from(parts[index] ?? "", "base64url");
  bytes[0] = (bytes[0] ?? 0) ^ 1;
  parts[index] = bytes.toString("base64url");
  return parts.join(".");
}

describe("parseEncryptionKey", () => {
  it("reads 64 hex characters, in either case, as 32 bytes", () => {
    expect(KEY).toHaveLength(32);
    expect(parseEncryptionKey(KEY_HEX.toUpperCase()).equals(KEY)).toBe(true);
  });

  it.each([
    ["too short", KEY_HEX.slice(0, 62)],
    ["too long", `${KEY_HEX}00`],
    ["not hex", `${KEY_HEX.slice(0, 62)}zz`],
  ])("refuses a key that is %s", (_case, hex) => {
    expect(() => parseEncryptionKey(hex)).toThrow(RangeError);
  });
});

describe("encryptStreamKey and decryptStreamKey", () => {
  it("round-trips a key", () => {
    expect(decryptStreamKey(encryptStreamKey(STREAM_KEY, KEY, TARGET), KEY, TARGET)).toBe(STREAM_KEY);
  });

  it("round-trips any characters a platform may use", () => {
    const odd = "live_123?pwd=s3cr3t&x=ä€ 🎥";
    expect(decryptStreamKey(encryptStreamKey(odd, KEY, TARGET), KEY, TARGET)).toBe(odd);
  });

  it("stores version, nonce, tag and ciphertext, never the key itself", () => {
    const stored = encryptStreamKey(STREAM_KEY, KEY, TARGET);
    const [version, iv, tag, ciphertext] = stored.split(".");
    expect(version).toBe("v1");
    expect(Buffer.from(iv ?? "", "base64url")).toHaveLength(12);
    expect(Buffer.from(tag ?? "", "base64url")).toHaveLength(16);
    expect(Buffer.from(ciphertext ?? "", "base64url")).toHaveLength(Buffer.byteLength(STREAM_KEY));
    expect(stored).not.toContain(STREAM_KEY);
    expect(stored).not.toContain(Buffer.from(STREAM_KEY).toString("base64url"));
  });

  it("uses a fresh nonce every time: the same key never encrypts the same way twice", () => {
    const stored = new Set(Array.from({ length: 20 }, () => encryptStreamKey(STREAM_KEY, KEY, TARGET)));
    expect(stored.size).toBe(20);
  });

  it("refuses another encryption key", () => {
    const stored = encryptStreamKey(STREAM_KEY, KEY, TARGET);
    expect(() => decryptStreamKey(stored, randomBytes(32), TARGET)).toThrow(StreamKeyDecryptionError);
  });

  it("refuses a value copied onto another target", () => {
    const stored = encryptStreamKey(STREAM_KEY, KEY, TARGET);
    expect(() => decryptStreamKey(stored, KEY, "sct_other")).toThrow(StreamKeyDecryptionError);
  });

  it.each([
    ["the nonce", 1],
    ["the tag", 2],
    ["the ciphertext", 3],
  ])("refuses a value whose %s was changed", (_part, index) => {
    const stored = encryptStreamKey(STREAM_KEY, KEY, TARGET);
    expect(() => decryptStreamKey(tamper(stored, index), KEY, TARGET)).toThrow(StreamKeyDecryptionError);
  });

  it.each([
    ["an unknown version", (s: string) => s.replace(/^v1\./, "v9.")],
    ["a missing part", (s: string) => s.split(".").slice(0, 3).join(".")],
    ["an extra part", (s: string) => `${s}.AAAA`],
    [
      "a short nonce",
      (s: string) =>
        s
          .split(".")
          .map((p, i) => (i === 1 ? "AAAA" : p))
          .join("."),
    ],
    ["plain text", () => STREAM_KEY],
  ])("refuses %s", (_case, mangle) => {
    const stored = mangle(encryptStreamKey(STREAM_KEY, KEY, TARGET));
    expect(() => decryptStreamKey(stored, KEY, TARGET)).toThrow(StreamKeyDecryptionError);
  });
});

describe("streamKeyHint", () => {
  it("keeps the last 4 characters of a key of 16 or more", () => {
    expect(streamKeyHint(STREAM_KEY)).toBe("qrst");
    expect(streamKeyHint("0123456789abcdef")).toBe("cdef");
  });

  it("keeps only the last 2 of a key of 8 to 15", () => {
    expect(streamKeyHint("0123456789abcde")).toBe("de");
    expect(streamKeyHint("01234567")).toBe("67");
  });

  it("keeps nothing of a shorter key", () => {
    expect(streamKeyHint("0123456")).toBe("");
    expect(streamKeyHint("")).toBe("");
  });
});

describe("decryptStreamKeyWithAny (LIVE-28)", () => {
  const OLD = parseEncryptionKey("ff".repeat(32));

  it("says which key opened the value: the current one first, then earlier ones", () => {
    expect(decryptStreamKeyWithAny(encryptStreamKey(STREAM_KEY, KEY, TARGET), [KEY, OLD], TARGET)).toEqual({
      streamKey: STREAM_KEY,
      keyIndex: 0,
    });
    expect(decryptStreamKeyWithAny(encryptStreamKey(STREAM_KEY, OLD, TARGET), [KEY, OLD], TARGET)).toEqual({
      streamKey: STREAM_KEY,
      keyIndex: 1,
    });
  });

  it("throws StreamKeyDecryptionError when no key opens it", () => {
    const stored = encryptStreamKey(STREAM_KEY, OLD, TARGET);
    expect(() => decryptStreamKeyWithAny(stored, [KEY], TARGET)).toThrow(StreamKeyDecryptionError);
    expect(() => decryptStreamKeyWithAny(stored, [], TARGET)).toThrow(StreamKeyDecryptionError);
  });
});
