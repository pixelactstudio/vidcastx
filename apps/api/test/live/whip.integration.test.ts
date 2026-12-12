/**
 * Going live from the browser (WHIP, L10) through the API: `POST /api/v1/whip/:liveStreamId` checks
 * the publish token and forwards the offer to the WebRTC listener of the stream's own ingest server
 * (a fake one here), `DELETE …/:sessionId` ends the session, and MediaMTX's own check of the token
 * (`/internal/live/auth`) does not count toward the rate limit, as every publisher comes through the API.
 */
import { app } from "@server/app";
import { moveLiveStream } from "@server/live/lifecycle";
import { signPublishToken } from "@server/live/publish-token";
import { liveSettings } from "@server/live/settings";
import { generateStreamKey } from "@server/live/stream-key";
import { liveAuthRateLimiter } from "@server/modules/internal/rate-limiter";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { generateId } from "@vidcastx/database/utils/id";

import { api, useTestApp } from "../helpers/app";
import { createOrganization } from "../helpers/auth";
import { FAKE_ANSWER, FAKE_SESSION_ID, FakeWhepServer } from "./fake-whep";
import { insertLiveStream, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const API = "http://localhost:4001/api/v1/whip";
const OFFER = "v=0\r\no=- 4611731400430051336 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
const READ_SECRET = "r".repeat(40);

const mediaMtx = new FakeWhepServer();
beforeAll(async () => {
  await mediaMtx.start();
});
afterAll(async () => {
  await mediaMtx.stop();
});

/** Give the install's ingest servers this WebRTC listener; null takes WebRTC away. */
function setWebrtcUrl(url: string | null): void {
  liveSettings.ingestServers = liveSettings.ingestServers.map((server) => ({ ...server, webrtcUrl: url }));
}

beforeEach(async () => {
  mediaMtx.reset();
  setWebrtcUrl(mediaMtx.baseUrl);
  liveSettings.readSecret = READ_SECRET;
  await liveAuthRateLimiter.clear();
});

type StreamOverrides = Parameters<typeof insertLiveStream>[1];

/** A standard-mode stream and a publish token for it. */
async function streamWithToken(overrides: StreamOverrides = {}) {
  const id = generateId("ls");
  const { hash } = generateStreamKey(id);
  const stream = await insertLiveStream(await createOrganization(), { id, streamKeyHash: hash, ...overrides });
  const { token } = await signPublishToken(stream.id, hash, 300);
  return { stream, token };
}

function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("origin", "https://studio.example");
  return app.handle(new Request(`${API}/${path}`, { ...init, headers }));
}

function offer(liveStreamId: string, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/sdp" };
  if (token !== null) headers.authorization = `Bearer ${token}`;
  return request(liveStreamId, { method: "POST", headers, body: OFFER });
}

async function errorOf(response: Response): Promise<string> {
  const body: unknown = await response.json();
  return typeof body === "object" && body !== null && "error" in body ? String(body.error) : "";
}

describe("POST /api/v1/whip/:liveStreamId", () => {
  it("forwards the offer with the publish token and answers with the SDP and the session URL", async () => {
    const { stream, token } = await streamWithToken();

    const res = await offer(stream.id, token);

    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toBe("application/sdp");
    expect(await res.text()).toBe(FAKE_ANSWER);
    expect(res.headers.get("location")).toBe(`${API}/${stream.id}/${FAKE_SESSION_ID}`);
    // Any site may publish with a token (bearer only, no cookie), and read where the session lives.
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-expose-headers")).toBe("Location");
    expect(mediaMtx.requests).toMatchObject([
      {
        method: "POST",
        path: `/live/${stream.id}/whip`,
        authorization: `Bearer ${token}`,
        contentType: "application/sdp",
        body: OFFER,
      },
    ]);
  });

  it("refuses a missing, foreign, expired or voided token without asking MediaMTX", async () => {
    const { stream } = await streamWithToken();
    const other = await streamWithToken();
    const { token: expired } = await signPublishToken(
      stream.id,
      stream.streamKeyHash,
      60,
      new Date(Date.now() - 10 * 60 * 1000),
    );
    const { token: voided } = await signPublishToken(stream.id, generateStreamKey(stream.id).hash, 300);

    for (const token of [null, other.token, expired, voided, "not-a-jwt"]) {
      const res = await offer(stream.id, token);
      expect(res.status).toBe(401);
      expect(await errorOf(res)).toBe("Invalid publish token");
    }
    expect(mediaMtx.requests).toHaveLength(0);
  });

  it("refuses a stream that cannot go live: disabled, already live, passthrough, or live off", async () => {
    const disabled = await streamWithToken({ status: "disabled" });
    const passthrough = await streamWithToken({ mode: "passthrough" });
    const live = await streamWithToken();
    expect((await moveLiveStream(live.stream.id, "connected")).ok).toBe(true);

    for (const { stream, token } of [disabled, passthrough, live]) {
      expect((await offer(stream.id, token)).status).toBe(403);
    }
    const idle = await streamWithToken();
    liveSettings.enabled = false;
    expect((await offer(idle.stream.id, idle.token)).status).toBe(403);
    expect(mediaMtx.requests).toHaveLength(0);
  });

  it("answers 404 when the stream's live server does not take WebRTC", async () => {
    const { stream, token } = await streamWithToken();
    setWebrtcUrl(null);

    const res = await offer(stream.id, token);

    expect(res.status).toBe(404);
    expect(mediaMtx.requests).toHaveLength(0);
  });

  it("answers 503 with Retry-After when MediaMTX cannot be reached, and 403 when it refuses", async () => {
    const { stream, token } = await streamWithToken();

    setWebrtcUrl("http://127.0.0.1:9");
    const unreachable = await offer(stream.id, token);
    expect(unreachable.status).toBe(503);
    expect(unreachable.headers.get("retry-after")).toBe("1");

    setWebrtcUrl(mediaMtx.baseUrl);
    mediaMtx.offerStatus = 401;
    expect((await offer(stream.id, token)).status).toBe(403);
    mediaMtx.offerStatus = 400;
    expect((await offer(stream.id, token)).status).toBe(400);
  });

  it("answers the preflight of any origin", async () => {
    const { stream } = await streamWithToken();

    const res = await request(stream.id, {
      method: "OPTIONS",
      headers: { "access-control-request-method": "POST", "access-control-request-headers": "authorization" },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-headers")).toContain("Authorization");
  });
});

describe("DELETE /api/v1/whip/:liveStreamId/:sessionId", () => {
  it("ends the session on MediaMTX with the session ID alone (the token may have expired)", async () => {
    const { stream } = await streamWithToken();

    const res = await request(`${stream.id}/${FAKE_SESSION_ID}`, { method: "DELETE" });

    expect(res.status).toBe(204);
    expect(mediaMtx.requests).toMatchObject([{ method: "DELETE", path: `/live/${stream.id}/whip/${FAKE_SESSION_ID}` }]);
  });

  it("answers 404 for a session MediaMTX does not know, and 400 for a session ID that is not one", async () => {
    const { stream } = await streamWithToken();

    mediaMtx.deleteStatus = 404;
    expect((await request(`${stream.id}/${FAKE_SESSION_ID}`, { method: "DELETE" })).status).toBe(404);
    expect((await request(`${stream.id}/..%2F..%2Fv3%2Fpaths`, { method: "DELETE" })).status).toBe(400);
  });
});

const auth = (body: { action: string; path: string; protocol: string; token?: string; password?: string }) =>
  api.internal.live.auth.post({ ip: "172.18.0.5", ...body });

describe("POST /internal/live/auth: the rate limit and WebRTC publishing", () => {
  it("does not count refused WebRTC publishes: every browser comes through the API", async () => {
    const { stream, token } = await streamWithToken();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await auth({ action: "publish", path: `live/${stream.id}`, protocol: "webrtc", token: "not-a-jwt" });
    }

    expect((await auth({ action: "publish", path: `live/${stream.id}`, protocol: "webrtc", token })).status).toBe(200);
  });

  it("still counts a guessed read secret that claims to be WebRTC", async () => {
    const { stream } = await streamWithToken();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await auth({ action: "read", path: `live/${stream.id}`, protocol: "webrtc", password: "guess" });
    }

    const { status } = await auth({ action: "read", path: `live/${stream.id}`, protocol: "webrtc", password: "guess" });

    expect(status).toBe(429);
  });
});
