import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface S3ClientConfig {
  region: string;
  /** Endpoint the server itself talks to (internal address). */
  endpoint: string;
  /** Endpoint presigned URLs are signed for: where browsers reach the bucket. Defaults to `endpoint`. */
  publicEndpoint?: string | undefined;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

/**
 * Two clients over the same bucket: `s3Client` for the server's own reads and writes, and
 * `presignClient` whose only job is signing URLs handed to browsers. The host is part of an
 * S3 signature, so a URL for a browser has to be signed against the address the browser uses.
 */
export function createS3Clients(config: S3ClientConfig): { s3Client: S3Client; presignClient: S3Client } {
  const make = (endpoint: string) =>
    new S3Client({
      region: config.region,
      endpoint,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      forcePathStyle: config.forcePathStyle,
    });
  const s3Client = make(config.endpoint);
  const publicEndpoint = config.publicEndpoint;
  return {
    s3Client,
    presignClient: publicEndpoint && publicEndpoint !== config.endpoint ? make(publicEndpoint) : s3Client,
  };
}

/** A presigned GET URL for one object, signed with `presignClient` (see `createS3Clients`). */
export async function presignGetObject(presignClient: S3Client, bucket: string, key: string, expiresIn: number) {
  return getSignedUrl(presignClient, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn });
}
