import { isViewerWrite } from "@server/auth/viewer";
import { describe, expect, it } from "vitest";

const viewer = { role: "viewer" as const };

function request(method: string, path: string): Request {
  return new Request(`http://localhost${path}`, { method });
}

describe("isViewerWrite (MKT-16)", () => {
  it("lets a viewer read", () => {
    expect(isViewerWrite(viewer, request("GET", "/api/v1/videos"))).toBe(false);
    expect(isViewerWrite(viewer, request("HEAD", "/api/v1/videos/vid_1"))).toBe(false);
  });

  it("lets a viewer mint a playback token to watch", () => {
    expect(isViewerWrite(viewer, request("POST", "/api/v1/videos/vid_1/playback-token"))).toBe(false);
    expect(isViewerWrite(viewer, request("POST", "/api/v1/live-streams/ls_1/playback-token"))).toBe(false);
  });

  it("refuses every other write, including routes added later", () => {
    expect(isViewerWrite(viewer, request("POST", "/api/v1/videos"))).toBe(true);
    expect(isViewerWrite(viewer, request("PATCH", "/api/v1/videos/vid_1"))).toBe(true);
    expect(isViewerWrite(viewer, request("DELETE", "/api/v1/folders/fld_1"))).toBe(true);
    expect(isViewerWrite(viewer, request("POST", "/api/v1/videos/vid_1/playback-token/extra"))).toBe(true);
    expect(isViewerWrite(viewer, request("PUT", "/api/v1/some-future-route"))).toBe(true);
  });

  it("never applies to other roles", () => {
    expect(isViewerWrite({ role: "member" }, request("POST", "/api/v1/videos"))).toBe(false);
  });
});
