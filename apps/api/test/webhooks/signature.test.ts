import { createHmac } from "node:crypto";
import { signWebhookPayload, verifyWebhookSignature } from "@server/webhooks/signature";
import { describe, expect, it } from "bun:test";

const SECRET = "whsec_test_secret";
const BODY = '{"id":"evt_1","type":"video.ready","createdAt":"2026-01-01T00:00:00.000Z","data":{}}';
const NOW = new Date("2026-01-01T00:00:00Z");
const NOW_UNIX = 1_767_225_600;

describe("signWebhookPayload", () => {
  it("produces a Stripe-style header over `<timestamp>.<body>`", () => {
    const header = signWebhookPayload(SECRET, BODY, NOW);
    // Independent computation of the documented scheme.
    const expected = createHmac("sha256", SECRET)
      .update(`${String(NOW_UNIX)}.${BODY}`)
      .digest("hex");
    expect(header).toBe(`t=${String(NOW_UNIX)},v1=${expected}`);
  });
});

describe("verifyWebhookSignature", () => {
  const header = signWebhookPayload(SECRET, BODY, NOW);

  it("accepts a fresh, correct signature", () => {
    expect(verifyWebhookSignature({ secret: SECRET, body: BODY, header, now: NOW })).toBe(true);
  });

  it("rejects a tampered body", () => {
    expect(verifyWebhookSignature({ secret: SECRET, body: `${BODY} `, header, now: NOW })).toBe(false);
  });

  it("rejects the wrong secret", () => {
    expect(verifyWebhookSignature({ secret: "whsec_other", body: BODY, header, now: NOW })).toBe(false);
  });

  it("rejects a timestamp outside the tolerance", () => {
    const later = new Date(NOW.getTime() + 301_000);
    expect(verifyWebhookSignature({ secret: SECRET, body: BODY, header, now: later })).toBe(false);
    expect(verifyWebhookSignature({ secret: SECRET, body: BODY, header, now: later, toleranceSeconds: 600 })).toBe(
      true,
    );
  });

  it("rejects malformed headers", () => {
    for (const bad of ["", "garbage", "t=abc,v1=00", `t=${String(NOW_UNIX)}`, `v1=${"0".repeat(64)}`]) {
      expect(verifyWebhookSignature({ secret: SECRET, body: BODY, header: bad, now: NOW })).toBe(false);
    }
  });

  it("accepts any matching v1 entry when several are present", () => {
    const v1 = header.split(",v1=")[1] ?? "";
    const multi = `t=${String(NOW_UNIX)},v1=${"0".repeat(64)},v1=${v1}`;
    expect(verifyWebhookSignature({ secret: SECRET, body: BODY, header: multi, now: NOW })).toBe(true);
  });
});
