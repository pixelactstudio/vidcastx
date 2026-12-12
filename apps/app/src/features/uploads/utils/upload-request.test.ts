import { describe, expect, it } from "vitest";

import {
  buildCompleteParts,
  buildCreateVideoBody,
  MAX_FILE_BYTES,
  resolveContentType,
  titleFromFilename,
  validateUploadFile,
} from "./upload-request";

describe("validateUploadFile", () => {
  const ok = { name: "demo.mp4", type: "video/mp4", size: 1024 };

  it("accepts a normal video", () => {
    expect(validateUploadFile(ok)).toBeNull();
  });

  it("accepts a container the browser reports no type for", () => {
    expect(validateUploadFile({ ...ok, name: "demo.MKV", type: "" })).toBeNull();
    // CFGM-12: broadcast and camera containers, from the list the API shares.
    expect(validateUploadFile({ ...ok, name: "master.mxf", type: "application/mxf" })).toBeNull();
    expect(validateUploadFile({ ...ok, name: "capture.ts", type: "video/mp2t" })).toBeNull();
  });

  it("rejects other file types and names without an extension", () => {
    expect(validateUploadFile({ ...ok, name: "notes.pdf" })).toMatch(/video or audio file/);
    expect(validateUploadFile({ ...ok, name: "mp4" })).toMatch(/video or audio file/);
  });

  it("rejects empty and oversized files", () => {
    expect(validateUploadFile({ ...ok, size: 0 })).toMatch(/empty/);
    expect(validateUploadFile({ ...ok, size: MAX_FILE_BYTES + 1 })).toMatch(/50 GB/);
  });

  it("rejects names longer than the API allows", () => {
    expect(validateUploadFile({ ...ok, name: `${"a".repeat(260)}.mp4` })).toMatch(/too long/);
  });
});

describe("resolveContentType", () => {
  it("keeps a video type from the browser", () => {
    expect(resolveContentType({ name: "a.mp4", type: "video/webm" })).toBe("video/webm");
  });

  it("derives the type from the extension when the browser gives none", () => {
    expect(resolveContentType({ name: "a.mkv", type: "" })).toBe("video/x-matroska");
    expect(resolveContentType({ name: "a.MOV", type: "" })).toBe("video/quicktime");
    expect(resolveContentType({ name: "master.mxf", type: "" })).toBe("application/mxf");
  });

  it("ignores a non-video type from the browser", () => {
    expect(resolveContentType({ name: "a.mp4", type: "application/octet-stream" })).toBe("video/mp4");
  });
});

describe("titleFromFilename", () => {
  it("drops the extension only", () => {
    expect(titleFromFilename("Team sync.final.mp4")).toBe("Team sync.final");
    expect(titleFromFilename("clip")).toBe("clip");
  });
});

describe("buildCreateVideoBody", () => {
  const file = { name: "Demo.mp4", type: "video/mp4" };

  it("builds the request with the chosen title, folder and visibility", () => {
    expect(buildCreateVideoBody({ file, title: "  My demo ", folderId: "fld_1", visibility: "public" })).toEqual({
      filename: "Demo.mp4",
      contentType: "video/mp4",
      title: "My demo",
      visibility: "public",
      folderId: "fld_1",
    });
  });

  it("falls back to the file name for an empty title and leaves out the root folder", () => {
    const body = buildCreateVideoBody({ file, title: "   ", folderId: null, visibility: "private" });
    expect(body.title).toBe("Demo");
    expect(body).not.toHaveProperty("folderId");
  });

  it("adds the description, external ID and passthrough when they are filled in", () => {
    const body = buildCreateVideoBody({
      file,
      title: "Demo",
      folderId: null,
      visibility: "private",
      description: "  A short demo  ",
      externalId: " rec_42 ",
      passthrough: '{"plan":"pro"}',
    });
    expect(body).toMatchObject({ description: "A short demo", externalId: "rec_42", passthrough: '{"plan":"pro"}' });
  });

  it("leaves blank optional fields out", () => {
    const body = buildCreateVideoBody({
      file,
      title: "Demo",
      folderId: null,
      visibility: "private",
      description: "  ",
      externalId: "",
      passthrough: " ",
    });
    expect(body).not.toHaveProperty("description");
    expect(body).not.toHaveProperty("externalId");
    expect(body).not.toHaveProperty("passthrough");
  });
});

describe("buildCompleteParts", () => {
  it("keeps only complete parts, in order", () => {
    expect(
      buildCompleteParts([
        { PartNumber: 2, ETag: "b" },
        { PartNumber: 1 },
        { ETag: "x" },
        { PartNumber: 1, ETag: "a" },
      ]),
    ).toEqual([
      { PartNumber: 1, ETag: "a" },
      { PartNumber: 2, ETag: "b" },
    ]);
  });
});
