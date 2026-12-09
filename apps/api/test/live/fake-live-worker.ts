import { createServer } from "node:http";
import type { Server } from "node:http";

import { liveOwnerKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

/**
 * A stand-in for the live worker's internal file server (`workers/live`):
 * `GET /live/<stream id>/<file>` (and the health at `/stats/<stream id>`)
 * answers what the test put there, anything else 404, and every request is
 * recorded.
 */
export class FakeLiveWorker {
  readonly requests: string[] = [];
  private readonly files = new Map<string, { body: Buffer; contentType: string; status?: number }>();
  private server: Server | null = null;
  private port = 0;

  get baseUrl(): string {
    return `http://127.0.0.1:${String(this.port)}`;
  }

  async start(): Promise<void> {
    const server = createServer((req, res) => {
      const path = req.url ?? "/";
      this.requests.push(`${req.method ?? "GET"} ${path}`);
      const file = this.files.get(path);
      if (!file) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(file.status ?? 200, { "content-type": file.contentType, "content-length": file.body.length });
      res.end(req.method === "HEAD" ? undefined : file.body);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    this.server = server;
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("the fake live worker has no TCP port");
    this.port = address.port;
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
    this.server = null;
  }

  /** Serve a playlist of `streamId`. */
  playlist(streamId: string, file: string, text: string): void {
    this.files.set(`/live/${streamId}/${file}`, {
      body: Buffer.from(text),
      contentType: "application/vnd.apple.mpegurl",
    });
  }

  /** Serve a segment of `streamId`. */
  segment(streamId: string, file: string, bytes: Buffer): void {
    this.files.set(`/live/${streamId}/${file}`, { body: bytes, contentType: "video/mp2t" });
  }

  /** Serve a live captions WebVTT segment of `streamId`. */
  vtt(streamId: string, file: string, text: string): void {
    this.files.set(`/live/${streamId}/${file}`, { body: Buffer.from(text), contentType: "text/vtt; charset=utf-8" });
  }

  /** Answer `GET /stats/<stream id>` with `body` as JSON (the worker's health sample). */
  health(streamId: string, body: unknown, status = 200): void {
    this.files.set(`/stats/${streamId}`, {
      body: Buffer.from(JSON.stringify(body)),
      contentType: "application/json",
      status,
    });
  }

  /** The requests made for `file` of `streamId`. */
  requestsFor(streamId: string, file: string): string[] {
    return this.requests.filter((request) => request.endsWith(`/live/${streamId}/${file}`));
  }

  /** Register this worker as the owner of `streamId`, as the live worker does. */
  async own(streamId: string): Promise<void> {
    await redis.set(liveOwnerKey(streamId), this.baseUrl, "EX", 30);
  }
}
