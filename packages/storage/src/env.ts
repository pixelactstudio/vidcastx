import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { withFileSecrets } from "@vidcastx/env-files";

export const env = createEnv({
  server: {
    S3_REGION: z.string().default("us-east-1"),
    S3_ENDPOINT: z.url(),
    // Address browsers reach the bucket at, when it differs from S3_ENDPOINT (e.g. S3_ENDPOINT is the
    // internal `http://minio:9000` while players load segments from a public URL). Presigned URLs are
    // signed for this host. Unset: presigned URLs use S3_ENDPOINT.
    S3_PUBLIC_ENDPOINT: z.url().optional(),
    S3_ACCESS_KEY_ID: z.string(),
    S3_SECRET_ACCESS_KEY: z.string(),
    S3_FORCE_PATH_STYLE: z
      .string()
      .default("true")
      .refine((s) => s === "true" || s === "false")
      .transform((s) => s === "true"), // Set default to false when using AWS buckets
    S3_BUCKET_NAME: z.string(),
    // Encryption at rest for every object Vidcastx writes (MKT-38). Unset: no header, the bucket's
    // default encryption decides. AES256 = SSE-S3 (provider-managed keys), aws:kms = SSE-KMS.
    S3_SSE: z.enum(["AES256", "aws:kms"]).optional(),
    // With S3_SSE=aws:kms: the KMS key ID, ARN or alias. Unset: the account's default KMS key.
    S3_SSE_KMS_KEY_ID: z.string().optional(),
  },

  shared: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  runtimeEnv: withFileSecrets(process.env),
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
