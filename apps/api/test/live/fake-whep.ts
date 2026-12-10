import { createServer } from "node:http";
import type { IncomingMessage, Server } from "node:http";

/** One request MediaMTX's WebRTC listener received. */
export interface WhepRequest {
  method: string;
  path: string;
  authorization: string | null;
  contentType: string | null;
  body: string;
}

export const FAKE_ANSWER = "v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
export const FAKE_SESSION_ID = "0b6f8c1e-8d4f-4f5e-9a51-3c0f2b7d9e10";

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * A stand-in for MediaMTX's WebRTC listener (`:8889`), which takes both directions: `POST
 * /webrtc/<id>/whep` (a viewer) and `POST /live/<id>/whip` (a browser going live) answer 201 with an SDP
 * answer and a `Location` like MediaMTX's (or `offerStatus` when set), `DELETE <that location>` answers
 * `deleteStatus`. Every request is recorded.
 */
/** The paths MediaMTX takes WHEP and WHIP offers on, with the live stream ID (query allowed). */
const OFFER_PATH = /^\/(?:webrtc\/(ls_[0-9A-Za-z]{21})\/whep|live\/(ls_[0-9A-Za-z]{21})\/whip)(?:\?|$)/;

/** The session URL MediaMTX gives for an offer path, built from fixed prefixes, or null for another path. */
function sessionLocation(path: string): string | null {
  const match = OFFER_PATH.exec(path);
  const [, viewer, publisher] = match ?? [];
  if (viewer !== undefined) return `/webrtc/${viewer}/whep/${FAKE_SESSION_ID}`;
  if (publisher !== undefined) return `/live/${publisher}/whip/${FAKE_SESSION_ID}`;
  return null;
}

export class FakeWhepServer {
  readonly requests: WhepRequest[] = [];
  offerStatus = 201;
  deleteStatus = 200;
  private server: Server | null = null;
  private port = 0;

  get baseUrl(): string {
    return `http://127.0.0.1:${String(this.port)}`;
  }

  async start(): Promise<void> {
    const server = createServer((req, res) => {
      readBody(req)
        .then((body) => {
          const path = req.url ?? "/";
          this.requests.push({
            method: req.method ?? "GET",
            path,
            authorization: req.headers.authorization ?? null,
            contentType: req.headers["content-type"] ?? null,
            body,
          });
          if (req.method === "DELETE") {
            res.writeHead(this.deleteStatus).end();
            return;
          }
          if (this.offerStatus !== 201) {
            res.writeHead(this.offerStatus, { "content-type": "application/json" }).end('{"error":"refused"}');
            return;
          }
          // Like MediaMTX: the session lives under the offer's own path, `/webrtc/<id>/whep/<session>`.
          const location = sessionLocation(path);
          if (location === null) {
            res.writeHead(404).end();
            return;
          }
          res
            .writeHead(201, {
              "content-type": "application/sdp",
              location,
            })
            .end(FAKE_ANSWER);
        })
        .catch((error: unknown) => {
          console.error("fake WHEP server: could not read the request", error);
          res.writeHead(500).end();
        });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    this.server = server;
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("the fake WHEP server has no TCP port");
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

  reset(): void {
    this.requests.length = 0;
    this.offerStatus = 201;
    this.deleteStatus = 200;
  }
}
