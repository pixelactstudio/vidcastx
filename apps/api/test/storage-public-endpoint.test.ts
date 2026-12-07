import { describe, expect, it } from "bun:test";

import { createS3Clients, presignGetObject } from "@vidcastx/storage/clients";

const BASE = {
  region: "us-east-1",
  endpoint: "http://minio:9000",
  accessKeyId: "key",
  secretAccessKey: "secret",
  forcePathStyle: true,
};

async function presignedUrl(config: Parameters<typeof createS3Clients>[0]): Promise<URL> {
  const { presignClient } = createS3Clients(config);
  return new URL(await presignGetObject(presignClient, "bucket", "a/b.ts", 60));
}

describe("presigned URL host", () => {
  it("uses the internal endpoint when no public endpoint is set", async () => {
    const url = await presignedUrl(BASE);
    expect(url.origin).toBe("http://minio:9000");
    expect(url.pathname).toBe("/bucket/a/b.ts");
  });

  it("signs for the public endpoint when one is set", async () => {
    const url = await presignedUrl({ ...BASE, publicEndpoint: "https://media.example.com" });
    expect(url.origin).toBe("https://media.example.com");
    expect(url.pathname).toBe("/bucket/a/b.ts");
    expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
  });

  it("keeps server-side calls on the internal endpoint", () => {
    const { s3Client, presignClient } = createS3Clients({ ...BASE, publicEndpoint: "https://media.example.com" });
    expect(s3Client).not.toBe(presignClient);
  });

  it("reuses one client when the public endpoint equals the internal one", () => {
    const { s3Client, presignClient } = createS3Clients({ ...BASE, publicEndpoint: BASE.endpoint });
    expect(s3Client).toBe(presignClient);
  });
});
