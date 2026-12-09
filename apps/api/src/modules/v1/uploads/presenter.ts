import type { uploads } from "@vidcastx/database/schema/upload-schema";

type Upload = typeof uploads.$inferSelect;

/** The public upload shape: an explicit allowlist (no token hash, no S3 session id). */
export function presentUpload(upload: Upload) {
  return {
    id: upload.id,
    videoId: upload.videoId,
    status: upload.status,
    corsOrigin: upload.corsOrigin,
    timeoutSeconds: upload.timeoutSeconds,
    expiresAt: upload.expiresAt,
    createdAt: upload.createdAt,
    updatedAt: upload.updatedAt,
  };
}

export type PublicUpload = ReturnType<typeof presentUpload>;
