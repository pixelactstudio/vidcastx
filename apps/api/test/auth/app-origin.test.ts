import { webAppOrigin } from "@server/auth/app-origin";
import { describe, expect, it } from "vitest";

describe("webAppOrigin", () => {
  it("prefers APP_URL over the trusted origins", () => {
    expect(webAppOrigin({ APP_URL: "https://videos.example.com", TRUSTED_ORIGINS: ["https://docs.example.com"] })).toBe(
      "https://videos.example.com",
    );
  });

  it("falls back to the first trusted origin, without a trailing slash", () => {
    expect(webAppOrigin({ TRUSTED_ORIGINS: ["https://videos.example.com/", "https://other.example.com"] })).toBe(
      "https://videos.example.com",
    );
  });

  it("has a local default when env validation is skipped", () => {
    expect(webAppOrigin({})).toBe("http://localhost:4000");
  });
});
