import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { VideoIngestJobData } from "@vidcastx/queue/types";
import { setIngestEnqueuer } from "@server/ingest/enqueue";
import { MAX_REDIRECTS } from "@server/ingest/fetch-source";
import { ingestVideo } from "@server/ingest/ingest";
import { ingestSettings } from "@server/ingest/settings";
import { createIngestWorker } from "@server/ingest/worker";
import { s3ObjectStorage, setObjectStorage } from "@server/lib/object-storage";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { isPrivateAddress } from "@server/webhooks/url-guard";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { Queue, QueueEvents } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";
import { getObjectBytes, objectExists } from "@vidcastx/storage";
import { resetDatabase } from "@vidcastx/testing/fixtures";

import { api } from "./helpers/app";
import { createSession } from "./helpers/auth";

/** Limits small enough to cross in a test. */
const MAX_BYTES = 64 * 1024;
const CONNECT_TIMEOUT_MS = 300;
const TOTAL_TIMEOUT_MS = 1500;
const CHUNK = 8 * 1024;

/** 32 KiB of known bytes: four chunks of 8 KiB. */
const VIDEO_BYTES = Buffer.alloc(4 * CHUNK, 7);

/**
 * A local file server. Plain `node:http` rather than the fetch-style helper,
 * so it can stream chunk by chunk, leave out Content-Length and stall.
 */
type Route = (request: IncomingMessage, response: ServerResponse) => void;

const routeTable: Record<string, Route> = {
  "/video.mp4": (_request, response) => {
    response.writeHead(200, { "content-type": "video/mp4", "content-length": String(VIDEO_BYTES.length) });
    response.end(VIDEO_BYTES);
  },
  "/download": (_request, response) => {
    // Chunked, no Content-Length, generic binary type.
    response.writeHead(200, { "content-type": "application/octet-stream" });
    for (let offset = 0; offset < VIDEO_BYTES.length; offset += CHUNK) {
      response.write(VIDEO_BYTES.subarray(offset, offset + CHUNK));
    }
    response.end();
  },
  "/huge-undeclared.mp4": (_request, response) => {
    // Twice the limit, chunked, so only counting while streaming can catch it.
    response.writeHead(200, { "content-type": "video/mp4" });
    const chunk = Buffer.alloc(CHUNK, 1);
    for (let sent = 0; sent < 2 * MAX_BYTES; sent += CHUNK) response.write(chunk);
    response.end();
  },
  "/huge-declared.mp4": (_request, response) => {
    response.writeHead(200, { "content-type": "video/mp4", "content-length": String(MAX_BYTES + 1) });
    response.end(Buffer.alloc(MAX_BYTES + 1, 1));
  },
  "/page.html": (_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<html>not a video</html>");
  },
  "/missing.mp4": (_request, response) => {
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("not found");
  },
  "/redirect-to-video": (_request, response) => {
    response.writeHead(302, { location: "/video.mp4" });
    response.end();
  },
  "/redirect-to-metadata": (_request, response) => {
    response.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" });
    response.end();
  },
  "/redirect-loop": (_request, response) => {
    response.writeHead(302, { location: "/redirect-loop" });
    response.end();
  },
  "/slow-headers.mp4": () => {
    // Never answers: the connect timeout must end it.
  },
  "/slow-body.mp4": (_request, response) => {
    // Headers and one chunk, then silence: the total timeout must end it.
    response.writeHead(200, { "content-type": "video/mp4", "content-length": String(VIDEO_BYTES.length) });
    response.write(VIDEO_BYTES.subarray(0, CHUNK));
  },
};
// Matched by comparing paths, so a request path never indexes into an object.
const routes = Object.entries(routeTable);

let server: Server;
let origin = "";
let requested: string[] = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = request.url ?? "/";
    requested.push(path);
    const match = routes.find(([routePath]) => routePath === path);
    if (match) {
      const [, route] = match;
      route(request, response);
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("file server is not listening on TCP");
  origin = `http://127.0.0.1:${String(address.port)}`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

/** Fetches the routes queue, captured instead of BullMQ so each test drives `ingestVideo`. */
let queued: VideoIngestJobData[] = [];
const defaults = { ...ingestSettings };

beforeEach(async () => {
  await resetDatabase();
  // The real MinIO bucket of this file: the fetch must land in `raw/` for real.
  setObjectStorage(s3ObjectStorage);
  requested = [];
  queued = [];
  setIngestEnqueuer((job) => {
    queued.push(job);
    return Promise.resolve();
  });
  setWebhookEnqueuer(() => Promise.resolve());
  Object.assign(ingestSettings, {
    // The file server is on loopback; tests of the guard turn this off.
    allowPrivateUrls: true,
    maxBytes: MAX_BYTES,
    connectTimeoutMs: CONNECT_TIMEOUT_MS,
    totalTimeoutMs: TOTAL_TIMEOUT_MS,
  });
});
afterEach(() => {
  Object.assign(ingestSettings, defaults);
});

/** An owner whose organization has a webhook endpoint, so sent events can be read back. */
async function ownerWithEndpoint() {
  const owner = await createSession();
  const [endpoint] = await db
    .insert(webhooks)
    .values({ id: generateId("wh"), orgId: owner.orgId, url: "https://93.184.216.34/hook", secret: "whsec_ingest" })
    .returning();
  if (!endpoint) throw new Error("failed to insert webhook fixture");
  return { owner, endpointId: endpoint.id };
}

async function eventTypes(endpointId: string): Promise<string[]> {
  const rows = await db
    .select({ eventType: webhookDeliveries.eventType })
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.endpointId, endpointId))
    .orderBy(webhookDeliveries.createdAt);
  return rows.map((row) => row.eventType);
}

/** Create a video from `url` through the API and return it with the fetch it queued. */
async function createFromUrl(headers: { cookie: string }, url: string, extra: { title?: string } = {}) {
  const { data, status, error } = await api.v1.videos.post({ input: { url }, ...extra }, { headers });
  if (status !== 200 || !data) throw new Error(`create failed with ${String(status)}: ${JSON.stringify(error)}`);
  const job = queued.find((item) => item.videoId === data.data.id);
  if (!job) throw new Error("no fetch was queued");
  return { video: data.data, job };
}

async function getVideo(headers: { cookie: string }, id: string) {
  const { data } = await api.v1.videos({ id }).get({ headers });
  if (!data) throw new Error(`video ${id} not found`);
  return data;
}

function rawKey(orgId: string, videoId: string, extension = "mp4"): string {
  return `raw/${orgId}/${videoId}.${extension}`;
}

/** Fail `video` with the client-safe reason and a `video.failed` event, and store nothing. */
async function expectFetchFailed(
  owner: { headers: { cookie: string }; orgId: string },
  videoId: string,
  endpointId: string,
) {
  const video = await getVideo(owner.headers, videoId);
  expect(video.status).toBe("failed");
  expect(video.failureReason).toBe("Could not fetch the source URL");
  expect(await eventTypes(endpointId)).toEqual(["video.created", "video.failed"]);
  expect(await objectExists(rawKey(owner.orgId, videoId))).toBe(false);
}

describe("creating a video from a URL", () => {
  it("creates a draft, queues the fetch and sends video.created", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();

    const { video, job } = await createFromUrl(owner.headers, `${origin}/clips/Launch%20Day.mov?sig=abc`);

    expect(video.status).toBe("draft");
    expect(video.title).toBe("Launch Day.mov");
    expect(job).toEqual({ videoId: video.id, orgId: owner.orgId, url: `${origin}/clips/Launch%20Day.mov?sig=abc` });
    expect(await eventTypes(endpointId)).toEqual(["video.created"]);
    // Nothing is fetched while creating.
    expect(requested).toEqual([]);
  });

  it("keeps a given title", async () => {
    const owner = await createSession();
    const { video } = await createFromUrl(owner.headers, `${origin}/video.mp4`, { title: "Keynote" });
    expect(video.title).toBe("Keynote");
  });

  it.each([
    ["ftp://files.example.com/a.mp4", "input.url must use http or https"],
    ["https://user:secret@files.example.com/a.mp4", "input.url must not contain credentials"],
    ["not a url", "input.url is not a valid URL"],
  ])("refuses %s", async (url, message) => {
    const owner = await createSession();
    const { status, error } = await api.v1.videos.post({ input: { url } }, { headers: owner.headers });
    expect(status).toBe(400);
    expect(error?.value).toEqual({ error: message });
    expect(queued).toEqual([]);
  });

  it("refuses both a filename and a URL, and neither", async () => {
    const owner = await createSession();
    const both = await api.v1.videos.post(
      { filename: "a.mp4", contentType: "video/mp4", input: { url: `${origin}/video.mp4` } },
      { headers: owner.headers },
    );
    const neither = await api.v1.videos.post({ title: "Nothing" }, { headers: owner.headers });

    expect(both.status).toBe(400);
    expect(both.error?.value).toEqual({ error: "Send either filename or input, not both" });
    expect(neither.status).toBe(400);
    expect(neither.error?.value).toEqual({ error: "Send filename to upload a file, or input.url to fetch one" });
  });

  it("fails the video at once when the fetch cannot be queued", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    setIngestEnqueuer(() => Promise.reject(new Error("redis is down")));

    const { data, status } = await api.v1.videos.post(
      { input: { url: `${origin}/video.mp4` } },
      { headers: owner.headers },
    );

    expect(status).toBe(200);
    await expectFetchFailed(owner, data?.data.id ?? "", endpointId);
  });
});

describe("fetching the source", () => {
  it("streams the file into raw/ and queues the video like a finished upload", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/video.mp4`);

    expect(await ingestVideo(job)).toBe("queued");

    expect((await getVideo(owner.headers, video.id)).status).toBe("queued");
    expect(await getObjectBytes(rawKey(owner.orgId, video.id))).toEqual(new Uint8Array(VIDEO_BYTES));
    expect(await eventTypes(endpointId)).toEqual(["video.created"]);
  });

  it("accepts application/octet-stream without a Content-Length", async () => {
    const owner = await createSession();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/download`);

    expect(await ingestVideo(job)).toBe("queued");
    expect(await getObjectBytes(rawKey(owner.orgId, video.id))).toEqual(new Uint8Array(VIDEO_BYTES));
  });

  it("follows a redirect to an allowed address", async () => {
    const owner = await createSession();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/redirect-to-video`);

    expect(await ingestVideo(job)).toBe("queued");
    expect(requested).toEqual(["/redirect-to-video", "/video.mp4"]);
    expect(await getObjectBytes(rawKey(owner.orgId, video.id))).toEqual(new Uint8Array(VIDEO_BYTES));
  });

  it("refuses a file larger than INGEST_MAX_BYTES while streaming, whatever the headers say", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/huge-undeclared.mp4`);

    expect(await ingestVideo(job)).toBe("failed");
    await expectFetchFailed(owner, video.id, endpointId);
  });

  it("refuses a declared Content-Length over INGEST_MAX_BYTES", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/huge-declared.mp4`);

    expect(await ingestVideo(job)).toBe("failed");
    await expectFetchFailed(owner, video.id, endpointId);
  });

  it("refuses a Content-Type that is not video/* or application/octet-stream", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/page.html`);

    expect(await ingestVideo(job)).toBe("failed");
    await expectFetchFailed(owner, video.id, endpointId);
  });

  it("fails on an HTTP error", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/missing.mp4`);

    expect(await ingestVideo(job)).toBe("failed");
    await expectFetchFailed(owner, video.id, endpointId);
  });

  it(`gives up after ${String(MAX_REDIRECTS)} redirects`, async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/redirect-loop`);

    expect(await ingestVideo(job)).toBe("failed");
    expect(requested).toHaveLength(MAX_REDIRECTS + 1);
    await expectFetchFailed(owner, video.id, endpointId);
  });

  it("times out when the source does not answer", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/slow-headers.mp4`);

    const started = Date.now();
    expect(await ingestVideo(job)).toBe("failed");
    expect(Date.now() - started).toBeLessThan(TOTAL_TIMEOUT_MS);
    await expectFetchFailed(owner, video.id, endpointId);
  });

  it("times out when the body stalls", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/slow-body.mp4`);

    expect(await ingestVideo(job)).toBe("failed");
    await expectFetchFailed(owner, video.id, endpointId);
  });

  it("does nothing for a video that is no longer a draft", async () => {
    const owner = await createSession();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/video.mp4`);
    await api.v1.videos({ id: video.id }).permanent.delete(undefined, { headers: owner.headers });

    expect(await ingestVideo(job)).toBe("skipped");
    expect(requested).toEqual([]);
  });
});

describe("the SSRF guard", () => {
  beforeEach(() => {
    ingestSettings.allowPrivateUrls = false;
  });

  it("refuses a private address without connecting to it", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/video.mp4`);

    expect(await ingestVideo(job)).toBe("failed");
    expect(requested).toEqual([]);
    await expectFetchFailed(owner, video.id, endpointId);
  });

  it("refuses a host that resolves to a private address", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, "http://media.test/video.mp4");

    expect(await ingestVideo(job, { resolve: () => Promise.resolve(["10.0.0.7"]) })).toBe("failed");
    await expectFetchFailed(owner, video.id, endpointId);
  });

  /** Lets the local file server through while every other private address stays refused. */
  const allowFileServer = { isPrivate: (ip: string) => ip !== "127.0.0.1" && isPrivateAddress(ip) };

  it("connects to the address it checked", async () => {
    const owner = await createSession();
    const port = new URL(origin).port;
    const { video, job } = await createFromUrl(owner.headers, `http://media.test:${port}/video.mp4`);

    // `media.test` does not exist in DNS: the request can only reach the server through the pinned address.
    const outcome = await ingestVideo(job, { ...allowFileServer, resolve: () => Promise.resolve(["127.0.0.1"]) });

    expect(outcome).toBe("queued");
    expect(await getObjectBytes(rawKey(owner.orgId, video.id))).toEqual(new Uint8Array(VIDEO_BYTES));
  });

  it("refuses a redirect to a private address", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/redirect-to-metadata`);

    expect(await ingestVideo(job, allowFileServer)).toBe("failed");
    expect(requested).toEqual(["/redirect-to-metadata"]);
    await expectFetchFailed(owner, video.id, endpointId);
  });
});

describe("the ingest worker", () => {
  const queueName = `video-ingest-test-${generateId("q")}`;
  let queue: Queue<VideoIngestJobData>;
  let events: QueueEvents;
  let worker: ReturnType<typeof createIngestWorker>;

  beforeAll(async () => {
    queue = new Queue<VideoIngestJobData>(queueName, { connection: redis });
    events = new QueueEvents(queueName, { connection: redis.duplicate() });
    worker = createIngestWorker({ queueName });
    await Promise.all([events.waitUntilReady(), worker.waitUntilReady()]);
  });
  afterAll(async () => {
    await worker.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  });

  it("runs a queued fetch", async () => {
    const owner = await createSession();
    const { video, job } = await createFromUrl(owner.headers, `${origin}/video.mp4`);

    const added = await queue.add("ingest", job);
    const result: unknown = await added.waitUntilFinished(events, 10_000);

    expect(result).toBe("queued");
    expect((await getVideo(owner.headers, video.id)).status).toBe("queued");
  });
});
