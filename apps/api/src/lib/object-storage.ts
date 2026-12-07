import {
  abortMultipartUpload,
  completeMultipartUpload,
  deleteFile,
  deleteFolder,
  getDownloadUrl,
  initMultipartUpload,
  listParts,
  objectExists,
  signMultipartPart,
} from "@vidcastx/storage";

export interface UploadedPart {
  PartNumber?: number;
  ETag?: string;
  Size?: number;
}

/**
 * The object-storage operations the API needs. Services depend on this
 * interface (via `objectStorage()`) instead of `@vidcastx/storage` directly,
 * so tests can swap in an in-memory fake where S3 itself is not under test.
 */
export interface ObjectStorage {
  signedGetUrl: (key: string) => Promise<string>;
  initMultipartUpload: (key: string, contentType: string) => Promise<string>;
  signMultipartPart: (key: string, uploadId: string, partNumber: number) => Promise<string>;
  completeMultipartUpload: (
    key: string,
    uploadId: string,
    parts: { ETag: string; PartNumber: number }[],
  ) => Promise<void>;
  listParts: (key: string, uploadId: string) => Promise<UploadedPart[]>;
  abortMultipartUpload: (key: string, uploadId: string) => Promise<void>;
  objectExists: (key: string) => Promise<boolean>;
  deleteObject: (key: string) => Promise<void>;
  /** Delete every object whose key starts with `prefix`. */
  deletePrefix: (prefix: string) => Promise<void>;
}

export const s3ObjectStorage: ObjectStorage = {
  signedGetUrl: getDownloadUrl,
  initMultipartUpload,
  signMultipartPart,
  async completeMultipartUpload(key, uploadId, parts) {
    await completeMultipartUpload(key, uploadId, parts);
  },
  listParts,
  async abortMultipartUpload(key, uploadId) {
    await abortMultipartUpload(key, uploadId);
  },
  objectExists,
  async deleteObject(key) {
    await deleteFile(key);
  },
  deletePrefix: deleteFolder,
};

let active: ObjectStorage = s3ObjectStorage;

export function objectStorage(): ObjectStorage {
  return active;
}

/** Test seam: replace the storage backend. Pass `s3ObjectStorage` to restore. */
export function setObjectStorage(storage: ObjectStorage): void {
  active = storage;
}
