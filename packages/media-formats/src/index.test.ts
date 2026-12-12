import { describe, expect, it } from "vitest";

import { ACCEPT_ATTRIBUTE, DEFAULT_MAX_UPLOAD_BYTES, mimeTypeOf, VIDEO_EXTENSIONS, videoFileExtension } from "./index";

describe("videoFileExtension", () => {
  it.each([
    ["clip.mp4", "mp4"],
    ["Master.MXF", "mxf"],
    ["broadcast.final.ts", "ts"],
    ["camera.dv", "dv"],
    ["disc.vob", "vob"],
    ["flash.f4v", "f4v"],
    ["podcast.MP3", "mp3"],
    ["voice.m4a", "m4a"],
    ["master.wav", "wav"],
  ])("accepts %s as %s", (name, extension) => {
    expect(videoFileExtension(name)).toBe(extension);
  });

  it.each(["notes.pdf", "mp4", ".mp4", "archive.mp4.zip", "noextension", "clip.toString", "clip.__proto__"])(
    "refuses %s",
    (name) => {
      expect(videoFileExtension(name)).toBeNull();
    },
  );
});

describe("the shared lists", () => {
  it("accept MXF and MPEG-TS, and every extension has a MIME type", () => {
    expect(VIDEO_EXTENSIONS).toEqual(expect.arrayContaining(["mxf", "ts", "mp4", "mov", "webm", "mkv"]));
    for (const extension of VIDEO_EXTENSIONS) expect(mimeTypeOf(extension)).toMatch(/^(video|audio|application)\//);
    expect(mimeTypeOf("mxf")).toBe("application/mxf");
  });

  it("builds the file input's accept attribute from the same list", () => {
    expect(ACCEPT_ATTRIBUTE.split(",")).toEqual(VIDEO_EXTENSIONS.map((extension) => `.${extension}`));
  });

  it("caps uploads at 50 GiB by default", () => {
    expect(DEFAULT_MAX_UPLOAD_BYTES).toBe(53_687_091_200);
  });
});
