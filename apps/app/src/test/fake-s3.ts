import { vi } from "vitest";

/** One part the app PUT to a presigned URL. */
export interface UploadedPart {
  url: string;
  bytes: number;
  /** Request headers sent with the PUT (presigned URLs sign some of them). */
  headers: Record<string, string>;
}

interface FakeS3Options {
  /** Keep every PUT pending, as a slow connection would, so a test can act mid-upload. */
  hold?: boolean;
}

/**
 * Stands in for the object store behind presigned part URLs. Uppy uploads
 * parts with `XMLHttpRequest`, so this replaces it for the current test:
 * each PUT is recorded and answered with an ETag, like S3.
 */
export function installFakeS3({ hold = false }: FakeS3Options = {}): { parts: UploadedPart[] } {
  const parts: UploadedPart[] = [];

  class FakeXhr {
    status = 0;
    responseText = "";
    responseType = "";
    timeout = 0;
    readonly upload = new EventTarget();
    private readonly events = new EventTarget();
    private url = "";
    private readonly headers: Record<string, string> = {};

    open(_method: string, url: string) {
      this.url = url;
    }

    setRequestHeader(name: string, value: string) {
      this.headers[name] = value;
    }

    addEventListener(type: string, listener: () => void) {
      this.events.addEventListener(type, listener);
    }

    getAllResponseHeaders() {
      return `etag: "etag-${String(parts.length)}"\r\n`;
    }

    send(body: Blob) {
      if (hold) return;
      queueMicrotask(() => {
        parts.push({ url: this.url, bytes: body.size, headers: this.headers });
        this.status = 200;
        this.events.dispatchEvent(new Event("load"));
      });
    }

    abort() {
      this.events.dispatchEvent(new Event("abort"));
    }
  }

  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  return { parts };
}
