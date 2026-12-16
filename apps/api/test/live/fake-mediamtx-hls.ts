import { createServer } from "node:http";
import type { Server } from "node:http";

/** One request MediaMTX's HLS server received: its path, query and `Authorization` header. */
export interface HlsRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  authorization: string | undefined;
}

interface Answer {
  status: number;
  body: Buffer;
  contentType: string;
}

/**
 * A stand-in for MediaMTX's HLS server (`hls: true`, LL-HLS): `GET /<path>/<file>` answers what
 * the test put there, anything else 404, and every request is recorded. It does not block: a
 * test that needs MediaMTX's answer to a blocking reload sets that answer up front.
 */
export class FakeMediaMtxHls {
  readonly requests: HlsRequest[] = [];
  private readonly answers = new Map<string, Answer>();
  private server: Server | null = null;
  private port = 0;

  get baseUrl(): string {
    return `http://127.0.0.1:${String(this.port)}`;
  }

  async start(): Promise<void> {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://fake");
      this.requests.push({
        method: req.method ?? "GET",
        path: decodeURIComponent(url.pathname),
        query: url.searchParams,
        authorization: req.headers.authorization,
      });
      const answer = this.answers.get(decodeURIComponent(url.pathname));
      if (!answer) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(answer.status, { "content-type": answer.contentType, "content-length": answer.body.length });
      res.end(req.method === "HEAD" ? undefined : answer.body);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    this.server = server;
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("the fake MediaMTX has no TCP port");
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

  /** Serve a playlist of a MediaMTX path (`live/<id>/720p`). */
  playlist(path: string, file: string, text: string, status = 200): void {
    this.answers.set(`/${path}/${file}`, {
      status,
      body: Buffer.from(text),
      contentType: "application/vnd.apple.mpegurl",
    });
  }

  /** Serve an init section, segment or part of a MediaMTX path. */
  file(path: string, file: string, bytes: Buffer): void {
    this.answers.set(`/${path}/${file}`, { status: 200, body: bytes, contentType: "video/mp4" });
  }

  /** The requests made for `file` of `path`. */
  requestsFor(path: string, file: string): HlsRequest[] {
    return this.requests.filter((request) => request.path === `/${path}/${file}`);
  }
}
