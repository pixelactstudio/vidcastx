import type { ServerSideEncryption } from "@aws-sdk/client-s3";

/** How new objects are encrypted at rest (MKT-38). */
export type StorageEncryption = "AES256" | "aws:kms";

/** The headers every write sends: none when the bucket's default encryption should decide. */
export interface EncryptionParams {
  ServerSideEncryption?: ServerSideEncryption;
  SSEKMSKeyId?: string;
}

/**
 * The server-side encryption headers for each write. `AES256` asks for keys the provider manages (SSE-S3);
 * `aws:kms` for a KMS key, `keyId` or else the account's default KMS key. A key without `aws:kms` is a
 * mistake, not a request for something else, so it stops startup.
 */
export function encryptionParams(mode: StorageEncryption | undefined, keyId: string | undefined): EncryptionParams {
  if (keyId && mode !== "aws:kms") throw new Error("S3_SSE_KMS_KEY_ID needs S3_SSE=aws:kms");
  if (!mode) return {};
  if (mode === "AES256") return { ServerSideEncryption: "AES256" };
  return keyId ? { ServerSideEncryption: "aws:kms", SSEKMSKeyId: keyId } : { ServerSideEncryption: "aws:kms" };
}
