import { parseScopes, scopeCovers, scopeForRequest } from "@server/auth/scopes";
import { describe, expect, it } from "vitest";

describe("scopeForRequest (API-03)", () => {
  it("reads a resource with GET and writes it with anything else", () => {
    expect(scopeForRequest("GET", "/api/v1/videos")).toBe("videos:read");
    expect(scopeForRequest("HEAD", "/api/v1/videos/vid_1")).toBe("videos:read");
    expect(scopeForRequest("POST", "/api/v1/videos")).toBe("videos:write");
    expect(scopeForRequest("DELETE", "/api/v1/videos/vid_1/permanent")).toBe("videos:write");
    expect(scopeForRequest("patch", "/api/v1/videos/vid_1")).toBe("videos:write");
  });

  it("counts folders, search, AI and captions as videos", () => {
    expect(scopeForRequest("GET", "/api/v1/folders/browse")).toBe("videos:read");
    expect(scopeForRequest("GET", "/api/v1/search")).toBe("videos:read");
    expect(scopeForRequest("POST", "/api/v1/ai/backfill")).toBe("videos:write");
    expect(scopeForRequest("POST", "/api/v1/videos/vid_1/captions")).toBe("videos:write");
  });

  it("counts playlists, the accessibility report and abuse reports as videos", () => {
    expect(scopeForRequest("GET", "/api/v1/playlists")).toBe("videos:read");
    expect(scopeForRequest("PUT", "/api/v1/playlists/pls_1/videos")).toBe("videos:write");
    expect(scopeForRequest("GET", "/api/v1/accessibility/report.csv")).toBe("videos:read");
    expect(scopeForRequest("PATCH", "/api/v1/reports/rpt_1")).toBe("videos:write");
    expect(scopeForRequest("GET", "/api/v1/videos/vid_1/viewers")).toBe("videos:read");
  });

  it("puts playback tokens and share links under playback", () => {
    expect(scopeForRequest("POST", "/api/v1/videos/vid_1/playback-token")).toBe("playback:write");
    expect(scopeForRequest("GET", "/api/v1/videos/vid_1/share-links")).toBe("playback:read");
    expect(scopeForRequest("DELETE", "/api/v1/videos/vid_1/share-links/shl_1")).toBe("playback:write");
  });

  it("maps uploads, live streams, webhooks and the organization", () => {
    expect(scopeForRequest("POST", "/api/v1/uploads")).toBe("uploads:write");
    expect(scopeForRequest("GET", "/api/v1/uploads/upl_1")).toBe("uploads:read");
    expect(scopeForRequest("POST", "/api/v1/live-streams/ls_1/reset-stream-key")).toBe("live:write");
    expect(scopeForRequest("GET", "/api/v1/webhooks/wh_1/deliveries")).toBe("webhooks:read");
    expect(scopeForRequest("PATCH", "/api/v1/organization/settings")).toBe("organization:write");
    expect(scopeForRequest("POST", "/api/v1/system/test-email")).toBe("organization:write");
  });

  it("puts the organization's AI settings and usage under organization (AI-18)", () => {
    expect(scopeForRequest("GET", "/api/v1/ai/usage")).toBe("organization:read");
    expect(scopeForRequest("PATCH", "/api/v1/ai/settings")).toBe("organization:write");
    expect(scopeForRequest("POST", "/api/v1/ai/backfill")).toBe("videos:write");
  });

  it("needs admin for anything no resource claims", () => {
    expect(scopeForRequest("GET", "/api/v1/signing-keys")).toBe("admin");
    expect(scopeForRequest("GET", "/api/v1/something-new")).toBe("admin");
    expect(scopeForRequest("GET", "/api/mcp")).toBe("admin");
  });
});

describe("scopeCovers", () => {
  it("lets admin do everything", () => {
    expect(scopeCovers(["admin"], "webhooks:write")).toBe(true);
    expect(scopeCovers(["admin"], "admin")).toBe(true);
  });

  it("lets write include read of the same resource only", () => {
    expect(scopeCovers(["videos:write"], "videos:read")).toBe(true);
    expect(scopeCovers(["videos:write"], "uploads:read")).toBe(false);
    expect(scopeCovers(["videos:read"], "videos:write")).toBe(false);
    expect(scopeCovers(["videos:read", "uploads:write"], "admin")).toBe(false);
  });
});

describe("parseScopes", () => {
  it("drops scopes this release does not know", () => {
    expect(parseScopes(["videos:read", "teleport:write", "admin"])).toEqual(["videos:read", "admin"]);
  });
});
