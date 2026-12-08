import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { putObject } from "@vidcastx/storage";
import { createS3Clients, presignGetObject } from "@vidcastx/storage/clients";
import { testObjectStorageServer } from "@vidcastx/testing/object-storage";

const server = testObjectStorageServer();
const { port } = new URL(server.endpoint);
/** The same MinIO reached at two different addresses: the server's own and the one browsers use. */
const INTERNAL = `http://127.0.0.1:${port}`;
const PUBLIC = `http://localhost:${port}`;
const bucket = process.env.S3_BUCKET_NAME ?? "";

const clients = createS3Clients({
  region: server.region,
  endpoint: INTERNAL,
  publicEndpoint: PUBLIC,
  accessKeyId: server.accessKeyId,
  secretAccessKey: server.secretAccessKey,
  forcePathStyle: true,
});

beforeAll(async () => {
  await putObject("playback/segment.ts", "segment bytes", "video/mp2t");
});

afterAll(() => {
  clients.s3Client.destroy();
  clients.presignClient.destroy();
});

describe("presigned URLs with a public endpoint", () => {
  it("point at the address browsers use, and download from it", async () => {
    const url = new URL(await presignGetObject(clients.presignClient, bucket, "playback/segment.ts", 60));

    expect(url.origin).toBe(PUBLIC);
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("segment bytes");
  });

  it("stop working when the host is swapped, because the host is part of the signature", async () => {
    const url = new URL(await presignGetObject(clients.presignClient, bucket, "playback/segment.ts", 60));
    const swapped = new URL(url);
    swapped.host = new URL(INTERNAL).host;

    expect((await fetch(swapped)).status).toBe(403);
  });

  it("leave the server's own client on the internal endpoint", async () => {
    const url = new URL(await presignGetObject(clients.s3Client, bucket, "playback/segment.ts", 60));

    expect(url.origin).toBe(INTERNAL);
  });
});

describe("without a public endpoint", () => {
  it("presigns against the internal endpoint", async () => {
    const same = createS3Clients({
      region: server.region,
      endpoint: INTERNAL,
      accessKeyId: server.accessKeyId,
      secretAccessKey: server.secretAccessKey,
      forcePathStyle: true,
    });

    const url = new URL(await presignGetObject(same.presignClient, bucket, "playback/segment.ts", 60));

    expect(url.origin).toBe(INTERNAL);
    expect((await fetch(url)).status).toBe(200);
    same.s3Client.destroy();
  });
});
