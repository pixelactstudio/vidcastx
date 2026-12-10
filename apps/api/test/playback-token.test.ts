import { signPlaybackToken, verifyPlaybackToken } from "@server/modules/v1/playback/token";
import { generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";

const TARGET = { playbackId: "pb_abc", orgId: "org_abc" };

/** An HS256 playback token for TARGET signed with `secret`. */
function sign(secret: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("pb_abc")
    .setAudience("playback")
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secret));
}

describe("playback tokens", () => {
  it("verifies a fresh token for its own playback ID", async () => {
    const { token, expiresAt } = await signPlaybackToken("pb_abc", 3600);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 3500 * 1000);
    expect(await verifyPlaybackToken(token, TARGET)).toBe(true);
  });

  it("rejects a token minted for another playback ID", async () => {
    const { token } = await signPlaybackToken("pb_other", 3600);
    expect(await verifyPlaybackToken(token, TARGET)).toBe(false);
  });

  it("rejects an expired token", async () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
    const { token } = await signPlaybackToken("pb_abc", 3600, twoHoursAgo);
    expect(await verifyPlaybackToken(token, TARGET)).toBe(false);
  });

  it("rejects garbage and tampered tokens", async () => {
    const { token } = await signPlaybackToken("pb_abc", 3600);
    expect(await verifyPlaybackToken("not-a-jwt", TARGET)).toBe(false);
    expect(await verifyPlaybackToken("a.b.c", TARGET)).toBe(false);
    expect(await verifyPlaybackToken(`${token.slice(0, -2)}xx`, TARGET)).toBe(false);
  });

  it("rejects a token signed with another secret", async () => {
    const foreign = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("pb_abc")
      .setAudience("playback")
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("another-secret-of-at-least-32-characters"));
    expect(await verifyPlaybackToken(foreign, TARGET)).toBe(false);
  });

  it("accepts a token signed with the previous secret during a rotation", async () => {
    // PLAYBACK_SIGNING_SECRET_PREVIOUS in test/setup/env.ts.
    expect(await verifyPlaybackToken(await sign("test-previous-playback-secret-at-least-32-chars"), TARGET)).toBe(true);
    expect(await verifyPlaybackToken(await sign("test-playback-signing-secret-at-least-32-chars"), TARGET)).toBe(true);
  });

  it("rejects an RS256 token without a key ID", async () => {
    const { privateKey } = await generateKeyPair("RS256");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setSubject("pb_abc")
      .setAudience("playback")
      .setExpirationTime("1h")
      .sign(privateKey);
    expect(await verifyPlaybackToken(token, TARGET)).toBe(false);
  });

  it("carries a share link's ID as jti", async () => {
    const { token } = await signPlaybackToken("pb_abc", 3600, new Date(), { jti: "custom-id" });
    const [, payload] = token.split(".");
    const claims: unknown = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8"));
    expect(claims).toMatchObject({ jti: "custom-id" });
    // A jti that is not a share link's leaves the token alone.
    expect(await verifyPlaybackToken(token, TARGET)).toBe(true);
  });
});
