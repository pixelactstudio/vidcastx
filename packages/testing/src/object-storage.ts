import { randomBytes } from "node:crypto";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { GenericContainer, Wait } from "testcontainers";

import { isContainerReuseEnabled } from "./container-reuse";

/** Chainguard's MinIO, the image `docker-compose.yml` runs, pinned for repeatable test runs. */
export const MINIO_IMAGE =
  "cgr.dev/chainguard/minio@sha256:616286de6ef3a1892876b126e745e152d8e03add6357203f8a1f854bdd1dce76";
const MINIO_PORT = 9000;
const MINIO_USER = "minio-test";
const MINIO_PASSWORD = "minio-test-password";
const REGION = "us-east-1";

export const S3_ENDPOINT_VARIABLE = "TEST_S3_ENDPOINT";

export interface TestObjectStorageServer {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface StartedTestObjectStorage extends TestObjectStorageServer {
  stop: () => Promise<void>;
}

/** Start MinIO. Each test file then gets its own bucket (`createTestBucket`). */
export async function startTestObjectStorage(): Promise<StartedTestObjectStorage> {
  const reuse = isContainerReuseEnabled();
  const definition = new GenericContainer(MINIO_IMAGE)
    .withCommand(["server", "/data"])
    .withEnvironment({ MINIO_ROOT_USER: MINIO_USER, MINIO_ROOT_PASSWORD: MINIO_PASSWORD })
    .withExposedPorts(MINIO_PORT)
    .withWaitStrategy(Wait.forHttp("/minio/health/ready", MINIO_PORT));
  const container = await (reuse ? definition.withReuse() : definition).start();
  return {
    endpoint: `http://${container.getHost()}:${String(container.getMappedPort(MINIO_PORT))}`,
    region: REGION,
    accessKeyId: MINIO_USER,
    secretAccessKey: MINIO_PASSWORD,
    stop: async () => {
      if (!reuse) await container.stop();
    },
  };
}

/** The MinIO server the global setup started, read back in a test file. */
export function testObjectStorageServer(): TestObjectStorageServer {
  const endpoint = process.env[S3_ENDPOINT_VARIABLE];
  if (!endpoint) {
    throw new Error(`${S3_ENDPOINT_VARIABLE} is missing: start object storage in the integration global setup.`);
  }
  return { endpoint, region: REGION, accessKeyId: MINIO_USER, secretAccessKey: MINIO_PASSWORD };
}

export function testS3Client(server: TestObjectStorageServer = testObjectStorageServer()): S3Client {
  return new S3Client({
    region: server.region,
    endpoint: server.endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: server.accessKeyId, secretAccessKey: server.secretAccessKey },
  });
}

/** Create an empty, uniquely named bucket and return its name. */
export async function createTestBucket(server: TestObjectStorageServer = testObjectStorageServer()): Promise<string> {
  const bucket = `vidcastx-test-${randomBytes(6).toString("hex")}`;
  const client = testS3Client(server);
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  } finally {
    client.destroy();
  }
  return bucket;
}
