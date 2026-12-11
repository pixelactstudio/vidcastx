import type { Readable } from "node:stream";
import type { ListedObject, ObjectInfo, ObjectStreamResult } from "@vidcastx/storage";

import {
  abortMultipartUpload,
  abortOpenMultipartUploads,
  completeMultipartUpload,
  deleteFile,
  deleteFolder,
  getDownloadUrl,
  getObjectBytes,
  getObjectStream,
  getObjectText,
  getUploadUrl,
  headObject,
  initMultipartUpload,
  listObjects,
  listParts,
  objectExists,
  putObject,
  signMultipartPart,
  uploadFile,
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
  /** Presigned GET URL; `expiresInSeconds` defaults to 1 hour. With `downloadName`, browsers save it as that file. */
  signedGetUrl: (key: string, expiresInSeconds?: number, downloadName?: string) => Promise<string>;
  /** Presigned PUT URL for one whole file; the client must send `Content-Type: <contentType>`. */
  signedPutUrl: (key: string, contentType: string) => Promise<string>;
  /** A small text object's body (playlists), or `null` when it does not exist. */
  readText: (key: string) => Promise<string | null>;
  /** An object's bytes (speech tracks), or `null` when it does not exist. */
  readBytes: (key: string) => Promise<Uint8Array | null>;
  /**
   * Stream an object, or one byte range of it (`range` is an HTTP `Range` value with a single
   * range), without holding it in memory: video segments served as a CDN's origin.
   */
  readStream: (key: string, range?: string) => Promise<ObjectStreamResult>;
  /** Size, type and validators of an object (HEAD), or `null` when it does not exist. */
  stat: (key: string) => Promise<ObjectInfo | null>;
  /** Store a small object (captions). */
  writeObject: (key: string, body: string | Uint8Array, contentType: string) => Promise<void>;
  /** Stream a body of unknown length into an object (a fetched source file); rejects if the stream errors. */
  writeStream: (key: string, body: Readable, contentType: string) => Promise<void>;
  initMultipartUpload: (key: string, contentType: string) => Promise<string>;
  /** Presigned PUT URL for one part; the client must send `Content-Type: <contentType>`. */
  signMultipartPart: (key: string, uploadId: string, partNumber: number, contentType: string) => Promise<string>;
  completeMultipartUpload: (
    key: string,
    uploadId: string,
    parts: { ETag: string; PartNumber: number }[],
  ) => Promise<void>;
  listParts: (key: string, uploadId: string) => Promise<UploadedPart[]>;
  abortMultipartUpload: (key: string, uploadId: string) => Promise<void>;
  /** Abort every multipart session still open on `key`; returns how many. */
  abortOpenMultipartUploads: (key: string) => Promise<number>;
  objectExists: (key: string) => Promise<boolean>;
  deleteObject: (key: string) => Promise<void>;
  /** Delete every object whose key starts with `prefix`. */
  deletePrefix: (prefix: string) => Promise<void>;
  /** Every object whose key starts with `prefix`, with its size, page by page. */
  listObjects: (prefix: string) => AsyncIterable<ListedObject>;
}

export const s3ObjectStorage: ObjectStorage = {
  signedGetUrl: getDownloadUrl,
  signedPutUrl: getUploadUrl,
  readText: getObjectText,
  readBytes: getObjectBytes,
  readStream: getObjectStream,
  stat: headObject,
  writeObject: putObject,
  async writeStream(key, body, contentType) {
    await uploadFile(key, body, contentType);
  },
  initMultipartUpload,
  signMultipartPart,
  async completeMultipartUpload(key, uploadId, parts) {
    await completeMultipartUpload(key, uploadId, parts);
  },
  listParts,
  async abortMultipartUpload(key, uploadId) {
    await abortMultipartUpload(key, uploadId);
  },
  abortOpenMultipartUploads,
  objectExists,
  async deleteObject(key) {
    await deleteFile(key);
  },
  deletePrefix: deleteFolder,
  listObjects,
};

let active: ObjectStorage = s3ObjectStorage;

export function objectStorage(): ObjectStorage {
  return active;
}

/** Test seam: replace the storage backend. Pass `s3ObjectStorage` to restore. */
export function setObjectStorage(storage: ObjectStorage): void {
  active = storage;
}
