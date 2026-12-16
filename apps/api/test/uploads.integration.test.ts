import { app } from "@server/app";
import { UploadService } from "@server/modules/v1/uploads/service";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { uploads } from "@vidcastx/database/schema/upload-schema";
import { insertFolder } from "@vidcastx/testing/fixtures";

import type { TestSession } from "./helpers/auth";
import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

const { storage } = useTestApp();

const ORIGIN = "https://customer.example";
const HOUR_MS = 60 * 60 * 1000;

async function createUpload(session: TestSession, body?: Parameters<typeof api.v1.uploads.post>[0]) {
  const { data, status, error } = await api.v1.uploads.post(body ?? { corsOrigin: ORIGIN }, {
    headers: session.headers,
  });
  if (status !== 200 || !data)
    throw new Error(`could not create an upload (status ${String(status)}): ${JSON.stringify(error)}`);
  return data;
}

describe("creating a direct upload", () => {
  it("creates the draft video at once and returns a URL carrying the upload token", async () => {
    const session = await createSession();
    const before = Date.now();

    const created = await createUpload(session, {
      corsOrigin: ORIGIN,
      video: {
        title: "Customer clip",
        description: "Sent from the browser",
        visibility: "public",
        externalId: "rec_42",
        passthrough: '{"user":7}',
      },
    });

    expect(created.id).toMatch(/^upl_/);
    expect(created.status).toBe("waiting");
    expect(created.url).toMatch(/^http:\/\/localhost:4001\/api\/v1\/direct-uploads\/vcxup_[\w-]{40,}$/);
    // The default timeout is one hour.
    const expiresAt = new Date(created.expiresAt).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + HOUR_MS - 1000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + HOUR_MS + 1000);

    const { data: video } = await api.v1.videos({ id: created.videoId ?? "" }).get({ headers: session.headers });
    expect(video).toMatchObject({
      status: "draft",
      title: "Customer clip",
      description: "Sent from the browser",
      visibility: "public",
      externalId: "rec_42",
      passthrough: '{"user":7}',
    });
  });

  it("names the draft 'Untitled video' when no title is given, and honours the timeout", async () => {
    const session = await createSession();

    const created = await createUpload(session, { corsOrigin: ORIGIN, timeoutSeconds: 600 });

    const { data: video } = await api.v1.videos({ id: created.videoId ?? "" }).get({ headers: session.headers });
    expect(video?.title).toBe("Untitled video");
    expect(new Date(created.expiresAt).getTime()).toBeLessThanOrEqual(Date.now() + 600_000 + 1000);
  });

  it("puts the draft in a folder of the organization", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);

    const created = await createUpload(session, { corsOrigin: ORIGIN, video: { folderId: folder.id } });

    const { data: video } = await api.v1.videos({ id: created.videoId ?? "" }).get({ headers: session.headers });
    expect(video?.folderId).toBe(folder.id);
  });

  it("refuses another organization's folder", async () => {
    const session = await createSession();
    const otherFolder = await insertFolder(await createOrganization());

    const { status } = await api.v1.uploads.post(
      { corsOrigin: ORIGIN, video: { folderId: otherFolder.id } },
      { headers: session.headers },
    );

    expect(status).toBe(400);
  });

  it.each(["customer.example", "https://customer.example/upload", "ftp://customer.example", "*"])(
    "refuses %s as a CORS origin",
    async (corsOrigin) => {
      const session = await createSession();

      const { status } = await api.v1.uploads.post({ corsOrigin }, { headers: session.headers });

      expect(status).toBe(400);
    },
  );

  it("refuses a timeout under a minute or over a week", async () => {
    const session = await createSession();

    const short = await api.v1.uploads.post({ corsOrigin: ORIGIN, timeoutSeconds: 59 }, { headers: session.headers });
    const long = await api.v1.uploads.post(
      { corsOrigin: ORIGIN, timeoutSeconds: 7 * 24 * 3600 + 1 },
      { headers: session.headers },
    );

    expect(short.status).toBe(400);
    expect(long.status).toBe(400);
  });

  it("works with an API key", async () => {
    const owner = await createSession();
    const { data: key } = await api.v1["api-keys"].post({ name: "server" }, { headers: owner.headers });

    const { status, data } = await api.v1.uploads.post(
      { corsOrigin: ORIGIN },
      { headers: { authorization: `Bearer ${key?.secret ?? ""}` } },
    );

    expect(status).toBe(200);
    expect(data?.status).toBe("waiting");
  });

  it("needs credentials", async () => {
    const { status } = await api.v1.uploads.post({ corsOrigin: ORIGIN });

    expect(status).toBe(401);
  });

  it("stores only a hash of the token", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    const token = created.url.split("/").at(-1) ?? "";

    const [row] = await db.select().from(uploads).where(eq(uploads.id, created.id));

    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(token);
  });
});

describe("reading direct uploads", () => {
  it("shows an upload without its token", async () => {
    const session = await createSession();
    const created = await createUpload(session, { corsOrigin: ORIGIN, timeoutSeconds: 900 });
    const token = created.url.split("/").at(-1) ?? "";

    const { data, status } = await api.v1.uploads({ id: created.id }).get({ headers: session.headers });

    expect(status).toBe(200);
    expect(data).toMatchObject({
      id: created.id,
      videoId: created.videoId,
      status: "waiting",
      corsOrigin: ORIGIN,
      timeoutSeconds: 900,
    });
    expect(JSON.stringify(data)).not.toContain(token);
    expect(data).not.toHaveProperty("tokenHash");
    expect(data).not.toHaveProperty("url");
  });

  it("lists the organization's uploads, newest first, filtered by status", async () => {
    const session = await createSession();
    const first = await createUpload(session);
    const second = await createUpload(session);
    await api.v1.uploads({ id: first.id }).cancel.post({}, { headers: session.headers });
    const stranger = await createSession();
    await createUpload(stranger);

    const { data: all } = await api.v1.uploads.get({ headers: session.headers });
    const { data: waiting } = await api.v1.uploads.get({ query: { status: "waiting" }, headers: session.headers });

    expect(all?.uploads.map((u) => u.id)).toEqual([second.id, first.id]);
    expect(all?.total).toBe(2);
    expect(waiting?.uploads.map((u) => u.id)).toEqual([second.id]);
  });

  it("hides other organizations' uploads", async () => {
    const owner = await createSession();
    const created = await createUpload(owner);
    const stranger = await createSession();

    const { status } = await api.v1.uploads({ id: created.id }).get({ headers: stranger.headers });

    expect(status).toBe(404);
  });
});

describe("cancelling a direct upload", () => {
  it("cancels a waiting upload and deletes its draft", async () => {
    const session = await createSession();
    const created = await createUpload(session);

    const { data, status } = await api.v1.uploads({ id: created.id }).cancel.post({}, { headers: session.headers });

    expect(status).toBe(200);
    expect(data?.status).toBe("cancelled");
    const { status: videoStatus } = await api.v1
      .videos({ id: created.videoId ?? "" })
      .get({ headers: session.headers });
    expect(videoStatus).toBe(404);
  });

  it("aborts the multipart upload the browser started", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    await app.handle(
      new Request(`${created.url}/multipart/init`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contentType: "video/mp4" }),
      }),
    );

    await api.v1.uploads({ id: created.id }).cancel.post({}, { headers: session.headers });

    expect(storage().abortedUploads).toEqual([`raw/${session.orgId}/${created.videoId ?? ""}`]);
  });

  it("refuses to cancel an upload that is no longer waiting", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    await api.v1.uploads({ id: created.id }).cancel.post({}, { headers: session.headers });

    const { status } = await api.v1.uploads({ id: created.id }).cancel.post({}, { headers: session.headers });

    expect(status).toBe(409);
  });
});

/** A request from the browser to the upload URL: no cookie, no key, only the token in the URL. */
async function browser(
  url: string,
  path: string,
  init: { method?: string; body?: unknown; origin?: string | null } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  if (origin !== null) headers.origin = origin;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return app.handle(
    new Request(`${url}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );
}

async function json(response: Response): Promise<Record<string, unknown>> {
  const body: unknown = await response.json();
  if (typeof body !== "object" || body === null) throw new TypeError("expected a JSON object");
  return Object.fromEntries(Object.entries(body));
}

/** Start the browser's multipart session and return its S3 upload id. */
async function startUpload(url: string): Promise<string> {
  const response = await browser(url, "/multipart/init", { method: "POST", body: { contentType: "video/mp4" } });
  expect(response.status).toBe(200);
  const { uploadId } = await json(response);
  if (typeof uploadId !== "string") throw new TypeError("init returned no uploadId");
  return uploadId;
}

describe("the browser's upload, authorized by the token alone", () => {
  it("runs init, sign-part, list-parts and complete, then queues the video", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    const key = `raw/${session.orgId}/${created.videoId ?? ""}`;

    const init = await browser(created.url, "/multipart/init", { method: "POST", body: { contentType: "video/mp4" } });
    expect(init.status).toBe(200);
    expect(init.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(init.headers.get("access-control-allow-credentials")).toBeNull();
    const initBody = await json(init);
    // KNOWN-03: init hands back the upload id only, never the storage key.
    expect(Object.keys(initBody)).toEqual(["uploadId"]);
    const { uploadId } = initBody;
    const id = typeof uploadId === "string" ? uploadId : "";

    const signed = await json(await browser(created.url, `/multipart/sign-part?uploadId=${id}&partNumber=1`));
    expect(signed.url).toContain("part=1");
    expect(signed.headers).toEqual({ "Content-Type": "video/mp4" });

    const listed = await browser(created.url, `/multipart/list-parts?uploadId=${id}`);
    expect(await listed.json()).toEqual([{ PartNumber: 1, ETag: "etag-1", Size: 1024 }]);

    const complete = await browser(created.url, "/multipart/complete", {
      method: "POST",
      body: { uploadId: id, parts: [{ ETag: "etag-1", PartNumber: 1 }] },
    });
    expect(complete.status).toBe(200);
    expect(storage().completedUploads).toEqual([key]);

    const { data: upload } = await api.v1.uploads({ id: created.id }).get({ headers: session.headers });
    expect(upload?.status).toBe("completed");
    const { data: video } = await api.v1.videos({ id: created.videoId ?? "" }).get({ headers: session.headers });
    expect(video?.status).toBe("queued");
  });

  it("accepts requests without an Origin, which come from servers and tools rather than browsers", async () => {
    const session = await createSession();
    const created = await createUpload(session);

    const init = await browser(created.url, "/multipart/init", {
      method: "POST",
      body: { contentType: "video/mp4" },
      origin: null,
    });

    expect(init.status).toBe(200);
  });

  it("refuses a wrong token", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    const wrong = created.url.replace(/[^/]{6}$/, "AAAAAA");

    const response = await browser(wrong, "/multipart/init", { method: "POST", body: { contentType: "video/mp4" } });

    expect(response.status).toBe(404);
    expect(storage().initiatedUploads).toEqual([]);
  });

  it("refuses an expired upload, even before the timeout job has run", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    await db
      .update(uploads)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(uploads.id, created.id));

    const response = await browser(created.url, "/multipart/init", {
      method: "POST",
      body: { contentType: "video/mp4" },
    });

    expect(response.status).toBe(410);
    expect(await json(response)).toEqual({ error: "This upload has expired" });
    expect(storage().initiatedUploads).toEqual([]);
  });

  it("refuses a cancelled upload", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    const uploadId = await startUpload(created.url);
    await api.v1.uploads({ id: created.id }).cancel.post({}, { headers: session.headers });

    const response = await browser(created.url, `/multipart/sign-part?uploadId=${uploadId}&partNumber=1`);

    expect(response.status).toBe(410);
    expect(await json(response)).toEqual({ error: "This upload was cancelled" });
  });

  it("refuses a completed upload", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    const uploadId = await startUpload(created.url);
    await browser(created.url, "/multipart/complete", {
      method: "POST",
      body: { uploadId, parts: [{ ETag: "etag-1", PartNumber: 1 }] },
    });

    const response = await browser(created.url, "/multipart/init", {
      method: "POST",
      body: { contentType: "video/mp4" },
    });

    expect(response.status).toBe(409);
  });

  it("refuses a wrong origin, without CORS headers", async () => {
    const session = await createSession();
    const created = await createUpload(session);

    const response = await browser(created.url, "/multipart/init", {
      method: "POST",
      body: { contentType: "video/mp4" },
      origin: "https://evil.example",
    });

    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(storage().initiatedUploads).toEqual([]);
  });

  it("refuses the web app's own origin, which only the app-wide policy trusts", async () => {
    const session = await createSession();
    const created = await createUpload(session);

    const response = await browser(created.url, "/multipart/init", {
      method: "POST",
      body: { contentType: "video/mp4" },
      origin: "http://localhost:4000",
    });

    expect(response.status).toBe(403);
  });

  it("gives a started upload the transfer window to finish, past the URL's own expiry", async () => {
    const session = await createSession();
    const created = await createUpload(session, { corsOrigin: ORIGIN, timeoutSeconds: 60 });
    const uploadId = await startUpload(created.url);

    const { data: started } = await api.v1.uploads({ id: created.id }).get({ headers: session.headers });
    expect(new Date(started?.expiresAt ?? 0).getTime()).toBeGreaterThan(Date.now() + 23 * HOUR_MS);
    // Two minutes later the start deadline has passed, but the transfer goes on.
    expect(await UploadService.timeOutExpired(new Date(Date.now() + 2 * 60 * 1000))).toBe(0);
    const response = await browser(created.url, `/multipart/sign-part?uploadId=${uploadId}&partNumber=2`);
    expect(response.status).toBe(200);
  });

  it("refuses a multipart session the upload did not start", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    await startUpload(created.url);

    const response = await browser(created.url, "/multipart/sign-part?uploadId=someone-else&partNumber=1");

    expect(response.status).toBe(400);
  });

  it("aborts the previous session when the browser starts again", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    await startUpload(created.url);

    await startUpload(created.url);

    expect(storage().abortedUploads).toEqual([`raw/${session.orgId}/${created.videoId ?? ""}`]);
  });

  it("marks the upload errored and the video failed when the browser aborts", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    const uploadId = await startUpload(created.url);

    const response = await browser(created.url, "/multipart/abort", { method: "DELETE", body: { uploadId } });

    expect(response.status).toBe(200);
    const { data: upload } = await api.v1.uploads({ id: created.id }).get({ headers: session.headers });
    expect(upload?.status).toBe("errored");
    const { data: video } = await api.v1.videos({ id: created.videoId ?? "" }).get({ headers: session.headers });
    expect(video?.status).toBe("failed");
  });

  it("limits part signing to 100 per 5 seconds per upload", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    const other = await createUpload(session);
    const uploadId = await startUpload(created.url);
    const otherId = await startUpload(other.url);

    for (let part = 1; part <= 100; part += 1) {
      const response = await browser(
        created.url,
        `/multipart/sign-part?uploadId=${uploadId}&partNumber=${String(part)}`,
      );
      expect(response.status).toBe(200);
    }
    const limited = await browser(created.url, `/multipart/sign-part?uploadId=${uploadId}&partNumber=101`);
    const elsewhere = await browser(other.url, `/multipart/sign-part?uploadId=${otherId}&partNumber=1`);

    expect(limited.status).toBe(429);
    expect(elsewhere.status).toBe(200);
  });
});

function preflight(url: string, origin: string): Promise<Response> {
  return app.handle(
    new Request(`${url}/multipart/init`, {
      method: "OPTIONS",
      headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" },
    }),
  );
}

describe("a direct upload over the size limit (UPLOAD_MAX_BYTES)", () => {
  it("deletes the file, refuses completion and leaves the upload waiting", async () => {
    const session = await createSession();
    const created = await createUpload(session);
    const uploadId = await startUpload(created.url);
    storage().completedObjectSize = 1024 * 1024 + 1;

    const complete = await browser(created.url, "/multipart/complete", {
      method: "POST",
      body: { uploadId, parts: [{ ETag: "etag-1", PartNumber: 1 }] },
    });

    expect(complete.status).toBe(413);
    expect(storage().objects.has(`raw/${session.orgId}/${created.videoId ?? ""}`)).toBe(false);
    const { data: upload } = await api.v1.uploads({ id: created.id }).get({ headers: session.headers });
    expect(upload?.status).toBe("waiting");
  });

  it("refuses a declared size over the limit at init", async () => {
    const session = await createSession();
    const created = await createUpload(session);

    const init = await browser(created.url, "/multipart/init", {
      method: "POST",
      body: { contentType: "video/mp4", size: 1024 * 1024 + 1 },
    });

    expect(init.status).toBe(413);
  });
});

describe("the upload URL's CORS preflight", () => {
  it("allows the upload's corsOrigin", async () => {
    const session = await createSession();
    const created = await createUpload(session);

    const response = await preflight(created.url, ORIGIN);

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(response.headers.get("access-control-allow-methods")).toContain("POST");
    expect(response.headers.get("access-control-allow-headers")).toContain("Content-Type");
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it.each(["https://evil.example", "http://localhost:4000"])("refuses %s", async (origin) => {
    const session = await createSession();
    const created = await createUpload(session);

    const response = await preflight(created.url, origin);

    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("refuses an unknown token", async () => {
    const response = await preflight("http://localhost:4001/api/v1/direct-uploads/vcxup_nope", ORIGIN);

    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });
});
