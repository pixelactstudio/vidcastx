import fs from "node:fs";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { CompletedPart } from "@aws-sdk/client-s3";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListMultipartUploadsCommand,
  ListObjectsV2Command,
  ListPartsCommand,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3ServiceException,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { createS3Clients } from "./clients";
import { encryptionParams } from "./encryption";
import { env } from "./env";

export const { s3Client, presignClient } = createS3Clients({
  region: env.S3_REGION,
  endpoint: env.S3_ENDPOINT,
  publicEndpoint: env.S3_PUBLIC_ENDPOINT,
  accessKeyId: env.S3_ACCESS_KEY_ID,
  secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
});

export const BUCKET_NAME = env.S3_BUCKET_NAME;

/** The server-side encryption headers every write carries (S3_SSE, S3_SSE_KMS_KEY_ID). */
const ENCRYPTION = encryptionParams(env.S3_SSE, env.S3_SSE_KMS_KEY_ID);

/** Default lifetime of a presigned URL: 1 hour. */
const DEFAULT_PRESIGN_SECONDS = 3600;

/**
 * Headers an upload URL signs on top of the host. Without `content-type` in
 * the signature, a holder of the URL could store any content type it likes.
 */
const UPLOAD_SIGNED_HEADERS = new Set(["content-type"]);

/**
 * Helper to generate a presigned URL for a given command. `signableHeaders`
 * are headers the client must send with exactly the signed values.
 */
async function generatePresignedUrl(
  // oxlint-disable-next-line typescript/no-explicit-any -- AWS SDK v3 Command generic surface varies per command; any is the pragmatic boundary
  command: any,
  expiresIn = DEFAULT_PRESIGN_SECONDS,
  signableHeaders?: Set<string>,
) {
  // oxlint-disable-next-line typescript/no-unsafe-argument -- see above
  return getSignedUrl(presignClient, command, { expiresIn, signableHeaders });
}

/**
 * Generates a presigned URL for uploading a file directly to S3. The client
 * must send `Content-Type: <contentType>`; any other value (or none) is refused.
 * @param key - The S3 key (file path).
 * @param contentType - The MIME type of the file.
 * @returns A promise that resolves to the signed upload URL.
 */
export async function getUploadUrl(key: string, contentType: string) {
  return generatePresignedUrl(
    new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      ContentType: contentType,
      ...ENCRYPTION,
    }),
    DEFAULT_PRESIGN_SECONDS,
    UPLOAD_SIGNED_HEADERS,
  );
}

/** A `Content-Disposition` that saves the file as `name`; quotes and control characters are dropped. */
function attachmentDisposition(name: string): string {
  // oxlint-disable-next-line no-control-regex -- control characters are what this strips
  const safe = name.replaceAll(/["\\\u0000-\u001F]/g, "");
  return `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}

/**
 * Generates a presigned URL for downloading/viewing a file from S3.
 * @param key - The S3 key (file path).
 * @param expiresIn - URL lifetime in seconds (default 1 hour).
 * @param downloadName - When set, browsers save the file under this name instead of showing it.
 * @returns A promise that resolves to the signed download URL.
 */
export async function getDownloadUrl(key: string, expiresIn = DEFAULT_PRESIGN_SECONDS, downloadName?: string) {
  return generatePresignedUrl(
    new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      ...(downloadName === undefined ? {} : { ResponseContentDisposition: attachmentDisposition(downloadName) }),
    }),
    expiresIn,
  );
}

/**
 * Reads a small text object (e.g. an HLS playlist) into memory.
 * @param key - The S3 key (file path).
 * @returns The object's body as UTF-8 text, or `null` when it does not exist.
 */
export async function getObjectText(key: string): Promise<string | null> {
  try {
    const { Body } = await s3Client.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
    if (!Body) return null;
    return await Body.transformToString("utf8");
  } catch (error) {
    if (error instanceof NoSuchKey) return null;
    throw error;
  }
}

/**
 * Reads an object into memory (e.g. a speech track for transcription).
 * @param key - The S3 key (file path).
 * @returns The object's bytes, or `null` when it does not exist.
 */
export async function getObjectBytes(key: string): Promise<Uint8Array | null> {
  try {
    const { Body } = await s3Client.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
    if (!Body) return null;
    return await Body.transformToByteArray();
  } catch (error) {
    if (error instanceof NoSuchKey) return null;
    throw error;
  }
}

/** What a reader needs to know about an object without its bytes. */
export interface ObjectInfo {
  /** Total size in bytes. */
  size: number;
  contentType: string | undefined;
  etag: string | undefined;
  lastModified: Date | undefined;
}

/** Part or all of an object, as a stream. */
export interface ObjectStream extends ObjectInfo {
  body: ReadableStream<Uint8Array>;
  /** Bytes in `body`: `size` for the whole object, less for a range. */
  contentLength: number;
  /** `bytes first-last/size` when a range was served, else `null`. */
  contentRange: string | null;
}

export type ObjectStreamResult =
  | { kind: "found"; object: ObjectStream }
  | { kind: "missing" }
  /** The range starts past the end of the object; `size` is the object's real size. */
  | { kind: "unsatisfiable"; size: number };

/**
 * Size, type and validators of an object, without downloading it.
 * @param key - The S3 key (file path).
 * @returns The object's details, or `null` when it does not exist.
 */
export async function headObject(key: string): Promise<ObjectInfo | null> {
  try {
    const response = await s3Client.send(new HeadObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
    return {
      size: response.ContentLength ?? 0,
      contentType: response.ContentType,
      etag: response.ETag,
      lastModified: response.LastModified,
    };
  } catch (error) {
    if (error instanceof NotFound) return null;
    throw error;
  }
}

function isInvalidRange(error: unknown): boolean {
  return error instanceof S3ServiceException && error.name === "InvalidRange";
}

/**
 * Streams an object, or one byte range of it, without holding it in memory (video segments).
 * @param key - The S3 key (file path).
 * @param range - An HTTP `Range` value with one range (`bytes=0-99`, `bytes=100-`, `bytes=-100`).
 */
export async function getObjectStream(key: string, range?: string): Promise<ObjectStreamResult> {
  try {
    const response = await s3Client.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key, Range: range }));
    if (!response.Body) return { kind: "missing" };
    const contentRange = response.ContentRange ?? null;
    const contentLength = response.ContentLength ?? 0;
    // `bytes 0-99/1234`: the total is after the slash. Without a range the body is the whole object.
    const total = contentRange
      ? Number.parseInt(contentRange.slice(contentRange.lastIndexOf("/") + 1), 10)
      : Number.NaN;
    return {
      kind: "found",
      object: {
        // The SDK types its web stream as `ReadableStream<any>`; the identity transform types it as bytes.
        body: response.Body.transformToWebStream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>()),
        size: Number.isNaN(total) ? contentLength : total,
        contentLength,
        contentRange,
        contentType: response.ContentType,
        etag: response.ETag,
        lastModified: response.LastModified,
      },
    };
  } catch (error) {
    if (error instanceof NoSuchKey) return { kind: "missing" };
    if (isInvalidRange(error)) {
      const info = await headObject(key);
      return info ? { kind: "unsatisfiable", size: info.size } : { kind: "missing" };
    }
    throw error;
  }
}

/**
 * Writes a small in-memory object (e.g. a WebVTT captions file).
 * @param key - The S3 key (destination path).
 * @param body - Text or bytes to store.
 * @param contentType - MIME type served with the object.
 */
export async function putObject(key: string, body: string | Uint8Array, contentType: string): Promise<void> {
  await s3Client.send(
    new PutObjectCommand({ Bucket: BUCKET_NAME, Key: key, Body: body, ContentType: contentType, ...ENCRYPTION }),
  );
}

/**
 * Downloads a file from S3 and saves it to a local path.
 * @param key - The S3 key (file path).
 * @param localPath - The local file system path to save the file.
 */
export async function downloadToPath(key: string, localPath: string) {
  const { Body } = await s3Client.send(
    new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
    }),
  );

  if (!Body) throw new Error("File not found in bucket");

  // @ts-expect-error - AWS SDK stream types are tricky with Node streams, but this works
  await pipeline(Body, fs.createWriteStream(localPath));
}

/**
 * Uploads a stream (a local file, or a body of unknown length) to S3 using
 * multipart upload if necessary. Only a few parts are held in memory at once.
 * @param key - The S3 key (destination path).
 * @param fileStream - The readable stream to store.
 * @param contentType - Optional MIME type.
 */
export async function uploadFile(key: string, fileStream: Readable, contentType?: string) {
  const upload = new Upload({
    client: s3Client,
    params: {
      Bucket: BUCKET_NAME,
      Key: key,
      Body: fileStream,
      ContentType: contentType,
      ...ENCRYPTION,
    },
  });

  return upload.done();
}

/**
 * Retrieves metadata for a file in S3 without downloading the content.
 * @param key - The S3 key (file path).
 * @returns File size, content type, and last modified date.
 */
export async function getFileMetadata(key: string) {
  const response = await s3Client.send(
    new HeadObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
    }),
  );
  return {
    size: response.ContentLength || 0,
    contentType: response.ContentType,
    lastModified: response.LastModified,
  };
}

/**
 * Checks whether an object exists, without downloading it.
 * @param key - The S3 key (file path).
 * @returns `true` when the object exists, `false` when S3 reports it missing.
 */
export async function objectExists(key: string): Promise<boolean> {
  try {
    await s3Client.send(new HeadObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
    return true;
  } catch (error) {
    if (error instanceof NotFound) return false;
    throw error;
  }
}

/**
 * Initiates a multipart upload.
 * @param key - The S3 key for the file.
 * @param contentType - The MIME type of the file.
 * @returns The UploadId for the multipart session.
 */
export async function initMultipartUpload(key: string, contentType: string) {
  const { UploadId } = await s3Client.send(
    new CreateMultipartUploadCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      ContentType: contentType,
      ...ENCRYPTION,
    }),
  );

  if (!UploadId) throw new Error("Failed to initialize multipart upload");
  return UploadId;
}

/** Set a header on an SDK middleware's request, which the middleware types as `unknown`. */
function setRequestHeader(request: unknown, name: string, value: string): void {
  if (typeof request !== "object" || request === null || !("headers" in request)) return;
  const { headers } = request;
  if (typeof headers === "object" && headers !== null) Reflect.set(headers, name, value);
}

/**
 * Generates a presigned URL for uploading a specific part of a multipart upload.
 * The client must send `Content-Type: <contentType>`; any other value (or none) is refused.
 * @param key - The S3 key.
 * @param uploadId - The multipart upload session ID.
 * @param partNumber - The part number (index).
 * @param contentType - The MIME type the upload was started with.
 * @returns A promise that resolves to the signed URL for the part.
 */
export async function signMultipartPart(key: string, uploadId: string, partNumber: number, contentType: string) {
  const command = new UploadPartCommand({
    Bucket: BUCKET_NAME,
    Key: key,
    UploadId: uploadId,
    PartNumber: partNumber,
  });
  // UploadPart has no ContentType field: add the header to the request before it is signed.
  command.middlewareStack.add(
    (next) => async (args) => {
      setRequestHeader(args.request, "content-type", contentType);
      return next(args);
    },
    { step: "build", name: "partContentType" },
  );
  return generatePresignedUrl(command, DEFAULT_PRESIGN_SECONDS, UPLOAD_SIGNED_HEADERS);
}

/**
 * Completes a multipart upload by stitching all parts together.
 * @param key - The S3 key.
 * @param uploadId - The multipart upload session ID.
 * @param parts - Array of completed parts with ETags.
 */
export async function completeMultipartUpload(key: string, uploadId: string, parts: CompletedPart[]) {
  return s3Client.send(
    new CompleteMultipartUploadCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: { Parts: parts },
    }),
  );
}

/**
 * Aborts a multipart upload, cleaning up any uploaded parts.
 * @param key - The S3 key.
 * @param uploadId - The multipart upload session ID.
 */
export async function abortMultipartUpload(key: string, uploadId: string) {
  return s3Client.send(
    new AbortMultipartUploadCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      UploadId: uploadId,
    }),
  );
}

/**
 * Aborts every multipart upload still open on `key` (their parts use storage
 * until aborted), whoever started them. Returns how many were aborted.
 * @param key - The S3 key.
 * @param pageSize - Sessions listed per request (S3's maximum is 1000).
 */
export async function abortOpenMultipartUploads(key: string, pageSize = 1000): Promise<number> {
  // Aborted sessions leave the listing, so each pass lists from the start again instead of paging with
  // markers (which not every S3-compatible server pages the same way within one key). `key` sorts before
  // every longer key it prefixes, so its sessions always come first.
  let aborted = 0;
  for (;;) {
    const page = await s3Client.send(
      new ListMultipartUploadsCommand({ Bucket: BUCKET_NAME, Prefix: key, MaxUploads: pageSize }),
    );
    const open = (page.Uploads ?? []).flatMap((upload) =>
      upload.Key === key && upload.UploadId ? [upload.UploadId] : [],
    );
    if (open.length === 0) return aborted;
    for (const uploadId of open) await abortMultipartUpload(key, uploadId);
    aborted += open.length;
  }
}

/**
 * Deletes a single file from S3.
 * @param key - The S3 key.
 */
export async function deleteFile(key: string) {
  return s3Client.send(
    new DeleteObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
    }),
  );
}

/** S3 accepted a DeleteObjects call but refused some of its keys; they are still stored. */
export class DeleteObjectsError extends Error {
  readonly failedKeys: string[];

  constructor(prefix: string, failures: { Key?: string; Code?: string; Message?: string }[]) {
    const first = failures[0];
    super(
      `Could not delete ${String(failures.length)} object(s) under ${prefix}: ${first?.Key ?? "?"} (${first?.Code ?? "unknown"}: ${first?.Message ?? ""})`,
    );
    this.name = "DeleteObjectsError";
    this.failedKeys = failures.flatMap((failure) => (failure.Key === undefined ? [] : [failure.Key]));
  }
}

/**
 * Deletes a "folder" (all objects with a given prefix) from S3, one listing
 * page (up to 1000 objects) at a time. DeleteObjects answers 200 even when it
 * refuses keys, so its per-key errors are checked: any refused key throws a
 * `DeleteObjectsError`, and the caller keeps its record for a retry.
 * @param prefix - The folder prefix (e.g., "videos/123/").
 */
export async function deleteFolder(prefix: string): Promise<void> {
  let continuationToken: string | undefined;
  do {
    const listed = await s3Client.send(
      new ListObjectsV2Command({ Bucket: BUCKET_NAME, Prefix: prefix, ContinuationToken: continuationToken }),
    );
    const objects = (listed.Contents ?? []).flatMap(({ Key }) => (Key === undefined ? [] : [{ Key }]));
    if (objects.length > 0) {
      const result = await s3Client.send(
        new DeleteObjectsCommand({ Bucket: BUCKET_NAME, Delete: { Objects: objects, Quiet: true } }),
      );
      if (result.Errors && result.Errors.length > 0) throw new DeleteObjectsError(prefix, result.Errors);
    }
    continuationToken = listed.IsTruncated === true ? listed.NextContinuationToken : undefined;
  } while (continuationToken !== undefined);
}

/** One object a listing found. */
export interface ListedObject {
  key: string;
  /** Size in bytes. */
  size: number;
}

/**
 * Every object whose key starts with `prefix`, one listing page (up to 1000
 * objects) at a time, so a large bucket is never held in memory.
 */
export async function* listObjects(prefix: string): AsyncGenerator<ListedObject> {
  let continuationToken: string | undefined;
  do {
    const listed = await s3Client.send(
      new ListObjectsV2Command({ Bucket: BUCKET_NAME, Prefix: prefix, ContinuationToken: continuationToken }),
    );
    for (const object of listed.Contents ?? []) {
      if (object.Key !== undefined) yield { key: object.Key, size: object.Size ?? 0 };
    }
    continuationToken = listed.IsTruncated === true ? listed.NextContinuationToken : undefined;
  } while (continuationToken !== undefined);
}

/**
 * Lists parts of a multipart upload.
 *
 * @param key
 * @param uploadId
 * @returns
 */
export async function listParts(key: string, uploadId: string) {
  const response = await s3Client.send(
    new ListPartsCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      UploadId: uploadId,
    }),
  );

  // We explicitly map the properties to prevent AWS SDK `Part` types from
  // leaking to other packages and causing TypeScript "non-portable" type
  // inference errors in the Elysia router (e.g., in apps/api).
  return (response.Parts ?? []).map((part) => {
    const out: { PartNumber?: number; ETag?: string; Size?: number } = {};
    if (part.PartNumber !== undefined) out.PartNumber = part.PartNumber;
    if (part.ETag !== undefined) out.ETag = part.ETag;
    if (part.Size !== undefined) out.Size = part.Size;
    return out;
  });
}
