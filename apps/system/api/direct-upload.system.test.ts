/**
 * A direct upload: the developer's server creates it with its API key, and a browser on the customer's site
 * uploads the file with only the URL it was handed, then the video is transcoded as usual.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { newTenant, testClip } from "../src/lib/api-client.ts";
import { parseJson } from "../src/lib/http.ts";

/** The customer's site, where the browser runs. */
const CUSTOMER_ORIGIN = "https://customer.example";

let tenant: Tenant;

beforeAll(async () => {
  tenant = await newTenant("direct");
});

/** A request the browser makes to the upload URL: its origin, no cookie, no key. */
async function fromBrowser(url: string, method: string, body?: unknown): Promise<Response> {
  return fetch(url, {
    method,
    headers: {
      origin: CUSTOMER_ORIGIN,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function preflight(url: string, origin: string): Promise<Response> {
  return fetch(`${url}/multipart/init`, {
    method: "OPTIONS",
    headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" },
  });
}

describe("direct upload", () => {
  let uploadUrl = "";
  let uploadId = "";
  let videoId = "";

  it("is created by the server with its API key, with a draft video", async () => {
    const created = await parseJson(
      await tenant.api.request("POST", "/api/v1/uploads", {
        corsOrigin: CUSTOMER_ORIGIN,
        video: { title: "Direct upload", visibility: "public" },
      }),
      z.object({ id: z.string(), videoId: z.string(), url: z.string(), status: z.literal("waiting") }),
      "create a direct upload",
    );
    uploadUrl = created.url;
    uploadId = created.id;
    videoId = created.videoId;

    expect((await tenant.api.getVideo(videoId)).status).toBe("draft");
  });

  it("answers the browser's preflight for the customer's origin only", async () => {
    const allowed = await preflight(uploadUrl, CUSTOMER_ORIGIN);
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(CUSTOMER_ORIGIN);

    const refused = await preflight(uploadUrl, "https://elsewhere.example");
    expect(refused.status).toBe(403);
    expect(refused.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("takes the file from the browser with only the upload URL, straight to storage", async () => {
    const { uploadId: session } = await parseJson(
      await fromBrowser(`${uploadUrl}/multipart/init`, "POST", { contentType: "video/mp4" }),
      z.object({ uploadId: z.string() }),
      "start the direct upload",
    );
    const signed = await parseJson(
      await fromBrowser(`${uploadUrl}/multipart/sign-part?uploadId=${encodeURIComponent(session)}&partNumber=1`, "GET"),
      z.object({ url: z.string(), headers: z.record(z.string(), z.string()) }),
      "sign a part",
    );

    // Storage holds the URL to the signed content type.
    const wrongType = await fetch(signed.url, {
      method: "PUT",
      headers: { "content-type": "text/html" },
      body: "<p>not a video</p>",
    });
    expect(wrongType.ok).toBe(false);

    const put = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: await testClip() });
    expect(put.status).toBe(200);
    const etag = put.headers.get("etag");
    if (!etag) throw new Error("storage returned no ETag for the part");

    const complete = await fromBrowser(`${uploadUrl}/multipart/complete`, "POST", {
      uploadId: session,
      parts: [{ ETag: etag, PartNumber: 1 }],
    });
    expect(complete.status).toBe(200);
  });

  it("is completed, and its video is transcoded until it is ready", async () => {
    const upload = await parseJson(
      await tenant.api.request("GET", `/api/v1/uploads/${uploadId}`),
      z.object({ status: z.string(), videoId: z.string() }),
      "get the direct upload",
    );
    expect(upload).toEqual({ status: "completed", videoId });

    const ready = await tenant.api.waitUntilReady(videoId);
    expect(ready.title).toBe("Direct upload");
  });

  it("stops working once completed", async () => {
    const again = await fromBrowser(`${uploadUrl}/multipart/init`, "POST", { contentType: "video/mp4" });

    expect(again.status).toBe(409);
  });
});
