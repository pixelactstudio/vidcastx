import type { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import type { ObjectStorage, UploadedPart } from "@server/lib/object-storage";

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
  /** When true, `completeMultipartUpload` does not create the object. */
  loseCompletedObjects = false;

  signedGetUrl(key: string, expiresInSeconds?: number): Promise<string> {
    const expires = expiresInSeconds === undefined ? "" : `&expires=${String(expiresInSeconds)}`;
    return Promise.resolve(`https://storage.test/${key}?signed=1${expires}`);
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
    return Promise.resolve(`upload-${key}`);
  }

  signMultipartPart(key: string, uploadId: string, partNumber: number, contentType: string): Promise<string> {
    const query = new URLSearchParams({ uploadId, part: String(partNumber), type: contentType });
    return Promise.resolve(`https://storage.test/${key}?${query.toString()}`);
  }

  completeMultipartUpload(key: string): Promise<void> {
    this.completedUploads.push(key);
    if (!this.loseCompletedObjects) this.objects.add(key);
    return Promise.resolve();
  }

  listParts(): Promise<UploadedPart[]> {
    return Promise.resolve([{ PartNumber: 1, ETag: "etag-1", Size: 1024 }]);
  }

  abortMultipartUpload(key: string): Promise<void> {
    this.abortedUploads.push(key);
    return Promise.resolve();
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
}
