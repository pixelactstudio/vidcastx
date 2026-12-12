import type { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import type { ObjectStorage, UploadedPart } from "@server/lib/object-storage";
import type { ListedObject, ObjectInfo, ObjectStreamResult } from "@vidcastx/storage";

const FAKE_ETAG = '"fake-etag"';
const FAKE_LAST_MODIFIED = new Date("2026-01-01T00:00:00Z");

/** First and last byte of a single `Range` value over `size` bytes, or null when it starts past the end. */
function byteRange(range: string, size: number): { first: number; last: number } | null {
  const [start = "", end = ""] = range.replace("bytes=", "").split("-");
  if (start === "") {
    const suffix = Math.min(Number(end), size);
    return { first: size - suffix, last: size - 1 };
  }
  const first = Number(start);
  if (first >= size) return null;
  return { first, last: end === "" ? size - 1 : Math.min(Number(end), size - 1) };
}

/**
 * In-memory stand-in for S3. Keeps a set of existing keys so routes that
 * HEAD or delete objects can be asserted on without MinIO.
 */
export class FakeObjectStorage implements ObjectStorage {
  readonly objects = new Set<string>();
  /** Text bodies for `readText`, keyed by storage key (playlists in tests). */
  readonly texts = new Map<string, string>();
  /** Binary bodies for `readBytes` (speech tracks in tests). */
  readonly bytes = new Map<string, Uint8Array>();
  /** Content type of each object written through `writeObject`. */
  readonly contentTypes = new Map<string, string>();
  readonly completedUploads: string[] = [];
  readonly abortedUploads: string[] = [];
  readonly initiatedUploads: string[] = [];
  /** Keys with a multipart session started and neither completed nor aborted. */
  readonly openUploads = new Set<string>();
  /** Keys whose open sessions `abortOpenMultipartUploads` aborted. */
  readonly sweptUploads: string[] = [];
  /** When true, `completeMultipartUpload` does not create the object. */
  loseCompletedObjects = false;
  /** Size `stat` reports for an object a multipart upload completed (no body is kept). */
  completedObjectSize = 1024;
  /** Objects a multipart upload completed, with the size `stat` reports for them. */
  private readonly completedSizes = new Map<string, number>();

  signedGetUrl(key: string, expiresInSeconds?: number, downloadName?: string): Promise<string> {
    const expires = expiresInSeconds === undefined ? "" : `&expires=${String(expiresInSeconds)}`;
    const attachment = downloadName === undefined ? "" : `&download=${encodeURIComponent(downloadName)}`;
    return Promise.resolve(`https://storage.test/${key}?signed=1${expires}${attachment}`);
  }

  signedPutUrl(key: string, contentType: string): Promise<string> {
    return Promise.resolve(`https://storage.test/${key}?put=1&type=${encodeURIComponent(contentType)}`);
  }

  /** Store a text object (e.g. a playlist) that `readText` will return. */
  putText(key: string, body: string): void {
    this.objects.add(key);
    this.texts.set(key, body);
  }

  readText(key: string): Promise<string | null> {
    return Promise.resolve(this.texts.get(key) ?? null);
  }

  /** Store a binary object that `readBytes` will return. */
  putBytes(key: string, body: Uint8Array): void {
    this.objects.add(key);
    this.bytes.set(key, body);
  }

  readBytes(key: string): Promise<Uint8Array | null> {
    return Promise.resolve(this.bytes.get(key) ?? null);
  }

  /** The stored body of `key` as bytes (text bodies encoded as UTF-8), or undefined. */
  private body(key: string): Uint8Array | undefined {
    const text = this.texts.get(key);
    return text === undefined ? this.bytes.get(key) : new TextEncoder().encode(text);
  }

  /** Every key read with `readStream`, with the range asked for: what the CDN origin fetched. */
  readonly streamed: { key: string; range: string | undefined }[] = [];

  readStream(key: string, range?: string): Promise<ObjectStreamResult> {
    this.streamed.push({ key, range });
    const body = this.body(key);
    if (body === undefined) return Promise.resolve({ kind: "missing" });
    const info = this.info(key, body);
    const span = range === undefined ? { first: 0, last: body.length - 1 } : byteRange(range, body.length);
    if (span === null) return Promise.resolve({ kind: "unsatisfiable", size: body.length });
    const slice = body.slice(span.first, span.last + 1);
    return Promise.resolve({
      kind: "found",
      object: {
        ...info,
        body: new Blob([slice]).stream(),
        contentLength: slice.length,
        contentRange:
          range === undefined ? null : `bytes ${String(span.first)}-${String(span.last)}/${String(body.length)}`,
      },
    });
  }

  stat(key: string): Promise<ObjectInfo | null> {
    const body = this.body(key);
    const completedSize = this.completedSizes.get(key);
    if (body === undefined && completedSize !== undefined && this.objects.has(key)) {
      return Promise.resolve({
        size: completedSize,
        contentType: undefined,
        etag: FAKE_ETAG,
        lastModified: FAKE_LAST_MODIFIED,
      });
    }
    if (body === undefined) return Promise.resolve(null);
    return Promise.resolve(this.info(key, body));
  }

  private info(key: string, body: Uint8Array): ObjectInfo {
    return {
      size: body.length,
      contentType: this.contentTypes.get(key),
      etag: FAKE_ETAG,
      lastModified: FAKE_LAST_MODIFIED,
    };
  }

  writeObject(key: string, body: string | Uint8Array, contentType: string): Promise<void> {
    if (typeof body === "string") this.putText(key, body);
    else this.putBytes(key, body);
    this.contentTypes.set(key, contentType);
    return Promise.resolve();
  }

  async writeStream(key: string, body: Readable, contentType: string): Promise<void> {
    await this.writeObject(key, new Uint8Array(await buffer(body)), contentType);
  }

  initMultipartUpload(key: string): Promise<string> {
    this.initiatedUploads.push(key);
    this.openUploads.add(key);
    return Promise.resolve(`upload-${key}`);
  }

  signMultipartPart(key: string, uploadId: string, partNumber: number, contentType: string): Promise<string> {
    const query = new URLSearchParams({ uploadId, part: String(partNumber), type: contentType });
    return Promise.resolve(`https://storage.test/${key}?${query.toString()}`);
  }

  completeMultipartUpload(key: string): Promise<void> {
    this.completedUploads.push(key);
    this.openUploads.delete(key);
    if (!this.loseCompletedObjects) {
      this.objects.add(key);
      this.completedSizes.set(key, this.completedObjectSize);
    }
    return Promise.resolve();
  }

  listParts(): Promise<UploadedPart[]> {
    return Promise.resolve([{ PartNumber: 1, ETag: "etag-1", Size: 1024 }]);
  }

  abortMultipartUpload(key: string): Promise<void> {
    this.abortedUploads.push(key);
    this.openUploads.delete(key);
    return Promise.resolve();
  }

  abortOpenMultipartUploads(key: string): Promise<number> {
    if (!this.openUploads.delete(key)) return Promise.resolve(0);
    this.sweptUploads.push(key);
    return Promise.resolve(1);
  }

  objectExists(key: string): Promise<boolean> {
    return Promise.resolve(this.objects.has(key));
  }

  deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
    this.texts.delete(key);
    this.bytes.delete(key);
    return Promise.resolve();
  }

  deletePrefix(prefix: string): Promise<void> {
    for (const key of this.objects) {
      if (key.startsWith(prefix)) this.objects.delete(key);
    }
    return Promise.resolve();
  }

  /** The objects under `prefix`, sized by their body, or as a completed upload. */
  async *listObjects(prefix: string): AsyncGenerator<ListedObject> {
    for (const key of [...this.objects].toSorted()) {
      if (!key.startsWith(prefix)) continue;
      // An await per object, as S3 pages would; the generator must await to be async.
      await Promise.resolve();
      yield { key, size: this.body(key)?.length ?? this.completedSizes.get(key) ?? 0 };
    }
  }
}
