import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  deleteFile,
  downloadToPath,
  getDownloadUrl,
  getFileMetadata,
  getObjectBytes,
  getObjectText,
  getUploadUrl,
  objectExists,
  putObject,
  uploadFile,
} from "@vidcastx/storage";

let workDirectory = "";

beforeAll(async () => {
  workDirectory = await mkdtemp(path.join(tmpdir(), "vidcastx-storage-"));
});

afterAll(async () => {
  await rm(workDirectory, { recursive: true, force: true });
});

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

describe("small objects", () => {
  it("stores text and reads it back as text and as bytes", async () => {
    await putObject("captions/en.vtt", "WEBVTT\n\n00:00.000 --> 00:01.000\nHello", "text/vtt");

    expect(await getObjectText("captions/en.vtt")).toBe("WEBVTT\n\n00:00.000 --> 00:01.000\nHello");
    expect(await getObjectBytes("captions/en.vtt")).toEqual(
      new TextEncoder().encode("WEBVTT\n\n00:00.000 --> 00:01.000\nHello"),
    );
  });

  it("stores raw bytes untouched", async () => {
    const bytes = Uint8Array.from([0, 255, 128, 7, 0]);
    await putObject("audio/speech.bin", bytes, "application/octet-stream");

    expect(await getObjectBytes("audio/speech.bin")).toEqual(bytes);
  });

  it("answers null for an object that does not exist", async () => {
    expect(await getObjectText("missing/file.txt")).toBeNull();
    expect(await getObjectBytes("missing/file.txt")).toBeNull();
  });

  it("reports whether an object exists", async () => {
    await putObject("exists/yes.txt", "x", "text/plain");

    expect(await objectExists("exists/yes.txt")).toBe(true);
    expect(await objectExists("exists/no.txt")).toBe(false);
  });

  it("reports size and content type without downloading", async () => {
    await putObject("meta/poster.txt", "twelve bytes", "text/plain");

    const metadata = await getFileMetadata("meta/poster.txt");

    expect(metadata.size).toBe(12);
    expect(metadata.contentType).toBe("text/plain");
    expect(metadata.lastModified).toBeInstanceOf(Date);
  });

  it("deletes one object and leaves its neighbours", async () => {
    await putObject("delete/a.txt", "a", "text/plain");
    await putObject("delete/b.txt", "b", "text/plain");

    await deleteFile("delete/a.txt");

    expect(await objectExists("delete/a.txt")).toBe(false);
    expect(await objectExists("delete/b.txt")).toBe(true);
  });
});

describe("presigned URLs", () => {
  it("lets a client upload with the signed URL", async () => {
    const url = await getUploadUrl("uploads/clip.txt", "text/plain");

    const response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "text/plain" },
      body: "from a browser",
    });

    expect(response.status).toBe(200);
    expect(await getObjectText("uploads/clip.txt")).toBe("from a browser");
    expect((await getFileMetadata("uploads/clip.txt")).contentType).toBe("text/plain");
  });

  it("refuses an upload whose content type differs from the signed one", async () => {
    const url = await getUploadUrl("uploads/page.html", "video/mp4");

    const response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "text/html" },
      body: "<script>alert(1)</script>",
    });

    expect(response.status).toBe(403);
    expect(await objectExists("uploads/page.html")).toBe(false);
  });

  it("refuses an upload that sends no content type", async () => {
    const url = await getUploadUrl("uploads/untyped.mp4", "video/mp4");

    const response = await fetch(url, { method: "PUT", body: new Uint8Array([1, 2, 3]) });

    // A missing signed header is a 400 on MinIO and a 403 on S3: either way, refused.
    expect(response.ok).toBe(false);
    expect(await objectExists("uploads/untyped.mp4")).toBe(false);
  });

  it("lets a client download with the signed URL", async () => {
    await putObject("downloads/hello.txt", "hello", "text/plain");

    const response = await fetch(await getDownloadUrl("downloads/hello.txt"));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("hello");
  });

  it("signs for one hour unless told otherwise", async () => {
    const defaulted = new URL(await getDownloadUrl("downloads/hello.txt"));
    const short = new URL(await getDownloadUrl("downloads/hello.txt", 90));

    expect(defaulted.searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(short.searchParams.get("X-Amz-Expires")).toBe("90");
  });

  it("refuses a download URL whose key was changed", async () => {
    await putObject("downloads/private.txt", "secret", "text/plain");
    await putObject("downloads/other.txt", "other", "text/plain");
    const forged = new URL(await getDownloadUrl("downloads/other.txt"));
    forged.pathname = forged.pathname.replace("other.txt", "private.txt");

    expect((await fetch(forged)).status).toBe(403);
  });
});

describe("files on disk", () => {
  it("downloads an object to a local path", async () => {
    await putObject("files/notes.txt", "saved to disk", "text/plain");
    const target = path.join(workDirectory, "notes.txt");

    await downloadToPath("files/notes.txt", target);

    expect(await readFile(target, "utf8")).toBe("saved to disk");
  });

  it("fails to download an object that does not exist", async () => {
    await expect(downloadToPath("files/absent.txt", path.join(workDirectory, "absent.txt"))).rejects.toThrow();
  });

  it("uploads a small file with its content type", async () => {
    const source = path.join(workDirectory, "small.vtt");
    await writeFile(source, "WEBVTT\n");

    await uploadFile("files/small.vtt", createReadStream(source), "text/vtt");

    expect(await getObjectText("files/small.vtt")).toBe("WEBVTT\n");
    expect((await getFileMetadata("files/small.vtt")).contentType).toBe("text/vtt");
  });

  it("uploads a file larger than one part in several parts, byte for byte", async () => {
    const bytes = randomBytes(11 * 1024 * 1024);
    const source = path.join(workDirectory, "large.bin");
    await writeFile(source, bytes);

    await uploadFile("files/large.bin", createReadStream(source), "application/octet-stream");

    expect((await getFileMetadata("files/large.bin")).size).toBe(bytes.length);
    const stored = await getObjectBytes("files/large.bin");
    expect(stored && sha256(stored)).toBe(sha256(bytes));
  });
});
