import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";

export type FetchHandler = (request: Request) => Response | Promise<Response>;

export interface FetchServer {
  /** `http://127.0.0.1:<port>`, no trailing slash. */
  url: string;
  port: number;
  close: () => Promise<void>;
}

function toRequest(incoming: IncomingMessage, origin: string): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item);
  }
  const method = incoming.method ?? "GET";
  const hasBody = method !== "GET" && method !== "HEAD";
  return new Request(new URL(incoming.url ?? "/", origin).href, {
    method,
    headers,
    body: hasBody ? Readable.toWeb(incoming) : null,
    duplex: "half",
  });
}

async function writeResponse(response: Response, outgoing: ServerResponse): Promise<void> {
  outgoing.statusCode = response.status;
  for (const [name, value] of response.headers) outgoing.setHeader(name, value);
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}

/**
 * A local HTTP server on a random port that answers with a web-standard
 * `fetch` handler (what `Bun.serve` offers), for fake upstreams in tests.
 */
export async function startFetchServer(handler: FetchHandler): Promise<FetchServer> {
  let origin = "http://127.0.0.1";
  const server = createServer((incoming, outgoing) => {
    void (async () => {
      try {
        await writeResponse(await handler(toRequest(incoming, origin)), outgoing);
      } catch (error) {
        console.error("[test server] handler failed", error);
        outgoing.statusCode = 500;
        outgoing.end();
      }
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("test server is not listening on TCP");
  const { port } = address;
  origin = `http://127.0.0.1:${String(port)}`;
  return {
    url: origin,
    port,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
  };
}
