import type { ObjectStorage, UploadedPart } from "@server/lib/object-storage";

/**
 * In-memory stand-in for S3. Keeps a set of existing keys so routes that
 * HEAD or delete objects can be asserted on without MinIO.
 */
export class FakeObjectStorage implements ObjectStorage {
  readonly objects = new Set<string>();
  readonly completedUploads: string[] = [];
  /** When true, `completeMultipartUpload` does not create the object. */
  loseCompletedObjects = false;

  signedGetUrl(key: string): Promise<string> {
    return Promise.resolve(`https://storage.test/${key}?signed=1`);
  }

  initMultipartUpload(key: string): Promise<string> {
    return Promise.resolve(`upload-${key}`);
  }

  signMultipartPart(key: string, uploadId: string, partNumber: number): Promise<string> {
    return Promise.resolve(`https://storage.test/${key}?uploadId=${uploadId}&part=${String(partNumber)}`);
  }

  completeMultipartUpload(key: string): Promise<void> {
    this.completedUploads.push(key);
    if (!this.loseCompletedObjects) this.objects.add(key);
    return Promise.resolve();
  }

  listParts(): Promise<UploadedPart[]> {
    return Promise.resolve([{ PartNumber: 1, ETag: "etag-1", Size: 1024 }]);
  }

  abortMultipartUpload(): Promise<void> {
    return Promise.resolve();
  }

  objectExists(key: string): Promise<boolean> {
    return Promise.resolve(this.objects.has(key));
  }

  deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
    return Promise.resolve();
  }

  deletePrefix(prefix: string): Promise<void> {
    for (const key of this.objects) {
      if (key.startsWith(prefix)) this.objects.delete(key);
    }
    return Promise.resolve();
  }
}
