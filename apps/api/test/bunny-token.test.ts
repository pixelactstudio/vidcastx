import { bunnyTokenQuery, verifyBunnyToken } from "@server/modules/v1/playback/bunny-token";
import { describe, expect, it } from "vitest";

const KEY = "bunny-security-key-for-tests";
const PATH = "/api/v1/playback/pb_abc/segments/signed/";
// 2030-01-01T00:00:00Z
const EXPIRES = 1_893_456_000;
// HMAC-SHA256(KEY, PATH + EXPIRES + "token_path=" + PATH), base64url without padding, worked out
// independently of this code (Bunny's advanced token formula with one signed parameter).
const TOKEN = "HS256-vcsoNd7OorRB5UU5ss6W-70BPD_q2SD87Te0Puf2ozk";
const BEFORE = new Date("2029-12-31T23:00:00Z");

describe("Bunny token authentication", () => {
  it("signs a directory token in Bunny's query form", () => {
    expect(bunnyTokenQuery(KEY, PATH, EXPIRES)).toBe(
      `token=${TOKEN}&token_path=%2Fapi%2Fv1%2Fplayback%2Fpb_abc%2Fsegments%2Fsigned%2F&expires=1893456000`,
    );
  });

  it("accepts its own token for the same path before it expires", () => {
    expect(verifyBunnyToken(KEY, { token: TOKEN, expires: EXPIRES, tokenPath: PATH }, PATH, BEFORE)).toBe(true);
  });

  it("refuses the token once it has expired", () => {
    const after = new Date("2030-01-01T00:00:01Z");
    expect(verifyBunnyToken(KEY, { token: TOKEN, expires: EXPIRES, tokenPath: PATH }, PATH, after)).toBe(false);
  });

  it("refuses a token for another video's path", () => {
    const other = "/api/v1/playback/pb_other/segments/signed/";
    expect(verifyBunnyToken(KEY, { token: TOKEN, expires: EXPIRES, tokenPath: PATH }, other, BEFORE)).toBe(false);
  });

  it("refuses a later expiry, another key and a tampered token", () => {
    const presented = { token: TOKEN, expires: EXPIRES, tokenPath: PATH };
    expect(verifyBunnyToken(KEY, { ...presented, expires: EXPIRES + 3600 }, PATH, BEFORE)).toBe(false);
    expect(verifyBunnyToken("another-key-entirely-000", presented, PATH, BEFORE)).toBe(false);
    expect(verifyBunnyToken(KEY, { ...presented, token: `${TOKEN.slice(0, -1)}A` }, PATH, BEFORE)).toBe(false);
    expect(verifyBunnyToken(KEY, { ...presented, expires: Number.NaN }, PATH, BEFORE)).toBe(false);
  });
});
