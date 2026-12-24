import { describe, expect, it } from "vitest";

import { insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

/**
 * Postgres cannot store a NUL byte in text. A fuzzer (the nightly OWASP ZAP scan) finds that on the first write
 * endpoint it tries, so every endpoint that stores a client string must answer 400 `{ error }`, not 500.
 */
const NUL = "\u0000";
const PUBLIC_URL = "https://93.184.216.34/hooks/vidcastx";
const UNSTORABLE = { error: "Request contains characters that cannot be stored, such as a null byte" };

describe("a NUL byte in a string field answers 400, not 500", () => {
  it("POST /api/v1/webhooks (url)", async () => {
    const session = await createSession();
    const { status, error } = await api.v1.webhooks.post(
      { url: `${PUBLIC_URL}/${NUL}`, events: [] },
      { headers: session.headers },
    );
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("POST /api/v1/webhooks (description)", async () => {
    const session = await createSession();
    const { status, error } = await api.v1.webhooks.post(
      { url: PUBLIC_URL, description: `bad${NUL}description`, enabled: true, events: [] },
      { headers: session.headers },
    );
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("PATCH /api/v1/webhooks/:id", async () => {
    const session = await createSession();
    const { data: created } = await api.v1.webhooks.post({ url: PUBLIC_URL }, { headers: session.headers });

    const { status, error } = await api.v1
      .webhooks({ id: created?.id ?? "" })
      .patch({ description: `bad${NUL}description` }, { headers: session.headers });
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("POST /api/v1/api-keys", async () => {
    const session = await createSession();
    const { status, error } = await api.v1["api-keys"].post({ name: `bad${NUL}name` }, { headers: session.headers });
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("POST /api/v1/folders", async () => {
    const session = await createSession();
    const { status, error } = await api.v1.folders.post(
      { name: `bad${NUL}name`, visibility: "private", color: "#112233", pinned: false, defaultVideoPrivate: true },
      { headers: session.headers },
    );
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("PATCH /api/v1/folders/:id", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);

    const { status, error } = await api.v1
      .folders({ id: folder.id })
      .patch({ name: `bad${NUL}name` }, { headers: session.headers });
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("POST /api/v1/videos", async () => {
    const session = await createSession();
    const { status, error } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4", title: `bad${NUL}title` },
      { headers: session.headers },
    );
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("PATCH /api/v1/videos/:id", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId);

    const { status, error } = await api.v1
      .videos({ id: video.id })
      .patch({ passthrough: `bad${NUL}data` }, { headers: session.headers });
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("GET /api/v1/videos (externalId filter)", async () => {
    const session = await createSession();
    const { status, error } = await api.v1.videos.get({
      query: { externalId: `bad${NUL}id` },
      headers: session.headers,
    });
    expect(status).toBe(400);
    expect(error?.value).toEqual(UNSTORABLE);
  });

  it("still stores a request without a NUL byte", async () => {
    const session = await createSession();
    const { status } = await api.v1.webhooks.post(
      { url: PUBLIC_URL, description: "plain", enabled: true, events: [] },
      { headers: session.headers },
    );
    expect(status).toBe(200);
  });
});
