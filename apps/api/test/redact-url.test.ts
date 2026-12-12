import { redactReferrer, redactUrl } from "@server/lib/redact-url";
import { describe, expect, it } from "vitest";

describe("redactUrl (OPS-02)", () => {
  it("keeps the path and the query names, never their values", () => {
    expect(redactUrl("http://api.example.com/api/v1/playback/pb_1/manifest.m3u8?token=abc&token=def&t=10")).toBe(
      "/api/v1/playback/pb_1/manifest.m3u8?token=[redacted]&t=[redacted]",
    );
  });

  it("hides the token segment of reset-password and direct-upload paths", () => {
    expect(redactUrl("http://x/api/auth/reset-password/SECRET")).toBe("/api/auth/reset-password/[redacted]");
    expect(redactUrl("http://x/api/v1/direct-uploads/vcxup_SECRET/parts/1")).toBe(
      "/api/v1/direct-uploads/[redacted]/parts/1",
    );
  });

  it("leaves other paths alone", () => {
    expect(redactUrl("http://x/api/v1/videos")).toBe("/api/v1/videos");
  });
});

describe("redactReferrer (OPS-02)", () => {
  it("keeps only the origin", () => {
    expect(redactReferrer("https://app.example.com/v/pb_1?token=SECRET")).toBe("https://app.example.com");
  });

  it("drops missing and unparsable referrers", () => {
    expect(redactReferrer(null)).toBeUndefined();
    expect(redactReferrer("not a url")).toBeUndefined();
  });
});
