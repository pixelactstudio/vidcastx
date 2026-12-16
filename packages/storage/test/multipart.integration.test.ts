import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  abortMultipartUpload,
  abortOpenMultipartUploads,
  completeMultipartUpload,
  getObjectBytes,
  initMultipartUpload,
  listParts,
  objectExists,
  signMultipartPart,
} from "@vidcastx/storage";

/** S3 refuses parts under 5 MiB except the last one. */
const MIN_PART_BYTES = 5 * 1024 * 1024;

const CONTENT_TYPE = "video/mp4";

/** Upload one part the way a browser does: PUT to the signed URL with the signed content type, read the ETag header. */
async function uploadPart(key: string, uploadId: string, partNumber: number, body: Uint8Array): Promise<string> {
  const response = await fetch(await signMultipartPart(key, uploadId, partNumber, CONTENT_TYPE), {
    method: "PUT",
    headers: { "Content-Type": CONTENT_TYPE },
    body,
  });
  expect(response.status).toBe(200);
  const etag = response.headers.get("etag");
  if (!etag) throw new Error("the storage server returned no ETag for the part");
  return etag;
}

describe("multipart upload", () => {
  it("assembles the parts in order into one object", async () => {
    const key = "raw/org/video/original.mp4";
    const first = randomBytes(MIN_PART_BYTES);
    const second = randomBytes(1234);

    const uploadId = await initMultipartUpload(key, "video/mp4");
    const firstTag = await uploadPart(key, uploadId, 1, first);
    const secondTag = await uploadPart(key, uploadId, 2, second);
    await completeMultipartUpload(key, uploadId, [
      { PartNumber: 1, ETag: firstTag },
      { PartNumber: 2, ETag: secondTag },
    ]);

    expect(await getObjectBytes(key)).toEqual(new Uint8Array(Buffer.concat([first, second])));
  });

  it("lists the parts uploaded so far with their numbers, sizes and ETags", async () => {
    const key = "raw/org/resume/original.mp4";
    const uploadId = await initMultipartUpload(key, "video/mp4");
    const firstTag = await uploadPart(key, uploadId, 1, randomBytes(MIN_PART_BYTES));
    const thirdTag = await uploadPart(key, uploadId, 3, randomBytes(77));

    expect(await listParts(key, uploadId)).toEqual([
      { PartNumber: 1, ETag: firstTag, Size: MIN_PART_BYTES },
      { PartNumber: 3, ETag: thirdTag, Size: 77 },
    ]);
  });

  it("lists no parts for a session nothing was uploaded to", async () => {
    const key = "raw/org/empty/original.mp4";
    const uploadId = await initMultipartUpload(key, "video/mp4");

    expect(await listParts(key, uploadId)).toEqual([]);
  });

  it("keeps the object invisible until the upload is completed", async () => {
    const key = "raw/org/pending/original.mp4";
    const uploadId = await initMultipartUpload(key, "video/mp4");
    await uploadPart(key, uploadId, 1, randomBytes(100));

    expect(await objectExists(key)).toBe(false);
  });

  it("discards the parts when aborted, and the session cannot be used again", async () => {
    const key = "raw/org/aborted/original.mp4";
    const uploadId = await initMultipartUpload(key, "video/mp4");
    await uploadPart(key, uploadId, 1, randomBytes(100));

    await abortMultipartUpload(key, uploadId);

    expect(await objectExists(key)).toBe(false);
    await expect(listParts(key, uploadId)).rejects.toThrow();
    await expect(completeMultipartUpload(key, uploadId, [{ PartNumber: 1, ETag: '"x"' }])).rejects.toThrow();
  });

  it("rejects a part URL for a session that does not exist", async () => {
    const response = await fetch(await signMultipartPart("raw/org/ghost.mp4", "no-such-session", 1, CONTENT_TYPE), {
      method: "PUT",
      headers: { "Content-Type": CONTENT_TYPE },
      body: randomBytes(10),
    });

    expect(response.status).toBe(404);
  });

  it("refuses a part sent with another content type than the signed one", async () => {
    const key = "raw/org/typed/original.mp4";
    const uploadId = await initMultipartUpload(key, CONTENT_TYPE);
    const url = await signMultipartPart(key, uploadId, 1, CONTENT_TYPE);

    const wrongType = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "text/html" },
      body: randomBytes(10),
    });
    const noType = await fetch(url, { method: "PUT", body: randomBytes(10) });

    expect(wrongType.status).toBe(403);
    // A missing signed header is a 400 on MinIO and a 403 on S3: either way, refused.
    expect(noType.ok).toBe(false);
    expect(await listParts(key, uploadId)).toEqual([]);
  });

  it("refuses to complete when a part is smaller than the minimum and not the last", async () => {
    const key = "raw/org/tiny/original.mp4";
    const uploadId = await initMultipartUpload(key, "video/mp4");
    const firstTag = await uploadPart(key, uploadId, 1, randomBytes(10));
    const secondTag = await uploadPart(key, uploadId, 2, randomBytes(10));

    await expect(
      completeMultipartUpload(key, uploadId, [
        { PartNumber: 1, ETag: firstTag },
        { PartNumber: 2, ETag: secondTag },
      ]),
    ).rejects.toThrow();
  });
});

describe("abortOpenMultipartUploads (API-13)", () => {
  it("aborts every open session on the key and leaves other keys alone", async () => {
    const key = "raw/org/abandoned/original.mp4";
    const other = "raw/org/abandoned/original.mp4.other";
    const first = await initMultipartUpload(key, CONTENT_TYPE);
    const second = await initMultipartUpload(key, CONTENT_TYPE);
    const kept = await initMultipartUpload(other, CONTENT_TYPE);

    expect(await abortOpenMultipartUploads(key)).toBe(2);

    await expect(listParts(key, first)).rejects.toThrow();
    await expect(listParts(key, second)).rejects.toThrow();
    expect(await listParts(other, kept)).toEqual([]);
    expect(await abortOpenMultipartUploads(key)).toBe(0);
  });

  it("follows the listing across pages", async () => {
    const key = "raw/org/paged/original.mp4";
    for (let session = 0; session < 3; session += 1) await initMultipartUpload(key, CONTENT_TYPE);

    expect(await abortOpenMultipartUploads(key, 1)).toBe(3);
    expect(await abortOpenMultipartUploads(key)).toBe(0);
  });
});
