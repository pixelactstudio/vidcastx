import type { FetchServer } from "@vidcastx/testing/http-server";
import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MachineApiError, MachineClient } from "@vidcastx/m2m";
import { startFetchServer } from "@vidcastx/testing/http-server";

const CLIENT_ID = "transcoder";
const CLIENT_SECRET = "s3cret";

interface RecordedRequest {
  method: string;
  path: string;
  authorization: string | null;
  contentType: string | null;
  body: string;
}

/** A fake API: issues numbered tokens valid for `expiresIn` seconds and answers `/api/ping`. */
function fakeApi(options: { expiresIn?: number; tokenResponse?: () => Response; pingResponse?: () => Response } = {}) {
  const requests: RecordedRequest[] = [];
  let issued = 0;
  return {
    requests,
    tokenRequests: () => requests.filter((request) => request.path === "/api/internal/token"),
    handler: async (request: Request): Promise<Response> => {
      const url = new URL(request.url);
      requests.push({
        method: request.method,
        path: url.pathname,
        authorization: request.headers.get("authorization"),
        contentType: request.headers.get("content-type"),
        body: await request.text(),
      });
      if (url.pathname === "/api/internal/token") {
        if (options.tokenResponse) return options.tokenResponse();
        issued += 1;
        return Response.json({ access_token: `token-${String(issued)}`, expires_in: options.expiresIn ?? 3600 });
      }
      return options.pingResponse?.() ?? Response.json({ ok: true });
    },
  };
}

let server: FetchServer | null = null;

async function clientFor(api: ReturnType<typeof fakeApi>): Promise<MachineClient> {
  server = await startFetchServer(api.handler);
  return new MachineClient({ apiUrl: server.url, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
}

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

let warn: MockInstance<Console["warn"]>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.useRealTimers();
  warn.mockRestore();
  await server?.close();
  server = null;
});

describe("authenticating", () => {
  it("exchanges the client credentials for a token, then calls the API with it", async () => {
    const api = fakeApi();
    const client = await clientFor(api);

    const result = await client.request("/api/ping");

    expect(result).toEqual({ ok: true });
    expect(api.requests).toEqual([
      {
        method: "POST",
        path: "/api/internal/token",
        authorization: null,
        contentType: "application/json",
        body: JSON.stringify({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET }),
      },
      { method: "GET", path: "/api/ping", authorization: "Bearer token-1", contentType: "application/json", body: "" },
    ]);
  });

  it("reuses the token for later calls", async () => {
    const api = fakeApi();
    const client = await clientFor(api);

    await client.request("/api/ping");
    await client.request("/api/ping");
    await client.request("/api/ping");

    expect(api.tokenRequests()).toHaveLength(1);
  });

  it("shares one token exchange between concurrent callers", async () => {
    const api = fakeApi();
    const client = await clientFor(api);

    await Promise.all(Array.from({ length: 5 }, () => client.request("/api/ping")));

    expect(api.tokenRequests()).toHaveLength(1);
    expect(api.requests.filter((request) => request.authorization === "Bearer token-1")).toHaveLength(5);
  });

  it("asks for a new token during the last minute before the old one expires", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") });
    const api = fakeApi({ expiresIn: 300 });
    const client = await clientFor(api);

    await client.request("/api/ping");
    vi.setSystemTime(new Date("2026-01-01T00:03:59Z"));
    await client.request("/api/ping");
    expect(api.tokenRequests()).toHaveLength(1);

    vi.setSystemTime(new Date("2026-01-01T00:04:01Z"));
    await client.request("/api/ping");

    expect(api.tokenRequests()).toHaveLength(2);
    expect(api.requests.at(-1)?.authorization).toBe("Bearer token-2");
  });
});

describe("when the token exchange fails", () => {
  it("rejects with the status and body the API returned", async () => {
    const api = fakeApi({ tokenResponse: () => new Response("bad credentials", { status: 401 }) });
    const client = await clientFor(api);

    const failure = await failureOf(client.request("/api/ping"));

    expect(failure).toMatchObject({ message: "Failed to authenticate transcoder: 401 bad credentials" });
    expect(api.requests.filter((request) => request.path === "/api/ping")).toHaveLength(0);
  });

  it("tries again on the next call instead of caching the failure", async () => {
    let healthy = false;
    const api = fakeApi({
      tokenResponse: () =>
        healthy ? Response.json({ access_token: "recovered", expires_in: 60 }) : new Response("down", { status: 503 }),
    });
    const client = await clientFor(api);
    await failureOf(client.request("/api/ping"));

    healthy = true;

    expect(await client.request("/api/ping")).toEqual({ ok: true });
    expect(api.requests.at(-1)?.authorization).toBe("Bearer recovered");
  });

  it.each<[string, unknown]>([
    ["no token", { expires_in: 60 }],
    ["an empty token", { access_token: "", expires_in: 60 }],
    ["no lifetime", { access_token: "abc" }],
    ["a zero lifetime", { access_token: "abc", expires_in: 0 }],
    ["a negative lifetime", { access_token: "abc", expires_in: -5 }],
    ["a lifetime that is not a number", { access_token: "abc", expires_in: "60" }],
    ["a body that is not an object", "just text"],
  ])("rejects a response with %s", async (_name, body) => {
    const api = fakeApi({ tokenResponse: () => Response.json(body) });
    const client = await clientFor(api);

    const failure = await failureOf(client.request("/api/ping"));

    expect(String(failure)).toContain("Unexpected token response");
  });
});

describe("when the API refuses a call", () => {
  it("rejects with a MachineApiError carrying the endpoint, status and body", async () => {
    const api = fakeApi({ pingResponse: () => new Response("video not found", { status: 404 }) });
    const client = await clientFor(api);

    const failure = await failureOf(client.request("/api/ping"));

    expect(failure).toBeInstanceOf(MachineApiError);
    expect(failure).toMatchObject({
      name: "MachineApiError",
      endpoint: "/api/ping",
      status: 404,
      message: "[M2M Client] API Error at /api/ping: 404 video not found",
    });
  });
});

describe("when the API rejects the token itself", () => {
  it.each([401, 403])("drops the cached token on %i and retries once with a fresh one", async (status) => {
    let rejectNext = false;
    const api = fakeApi({
      pingResponse: () => {
        if (!rejectNext) return Response.json({ ok: true });
        rejectNext = false;
        return new Response("token signed with an old secret", { status });
      },
    });
    const client = await clientFor(api);
    await client.request("/api/ping");
    rejectNext = true;

    expect(await client.request("/api/ping", { method: "PATCH", body: "{}" })).toEqual({ ok: true });

    expect(api.tokenRequests()).toHaveLength(2);
    const pings = api.requests.filter((request) => request.path === "/api/ping");
    expect(pings.map((request) => request.authorization)).toEqual([
      "Bearer token-1",
      "Bearer token-1",
      "Bearer token-2",
    ]);
    expect(pings.at(-1)).toMatchObject({ method: "PATCH", body: "{}" });
  });

  it("gives up after one retry when the fresh token is refused too", async () => {
    const api = fakeApi({ pingResponse: () => new Response("nope", { status: 401 }) });
    const client = await clientFor(api);

    const failure = await failureOf(client.request("/api/ping"));

    expect(failure).toMatchObject({ name: "MachineApiError", status: 401 });
    expect(api.tokenRequests()).toHaveLength(2);
    expect(api.requests.filter((request) => request.path === "/api/ping")).toHaveLength(2);
  });

  it("reports a failed token exchange as a MachineApiError with its status", async () => {
    const api = fakeApi({ tokenResponse: () => new Response("unavailable", { status: 503 }) });
    const client = await clientFor(api);

    expect(await failureOf(client.request("/api/ping"))).toMatchObject({
      name: "MachineApiError",
      endpoint: "/api/internal/token",
      status: 503,
    });
  });
});

describe("request options", () => {
  it("passes the method and body through", async () => {
    const api = fakeApi();
    const client = await clientFor(api);

    await client.request("/api/ping", { method: "PATCH", body: JSON.stringify({ status: "processing" }) });

    expect(api.requests.at(-1)).toMatchObject({ method: "PATCH", body: '{"status":"processing"}' });
  });

  it("keeps the caller's headers and content type, and always sets the authorization", async () => {
    const api = fakeApi();
    const client = await clientFor(api);

    await client.request("/api/ping", {
      headers: { "Content-Type": "text/plain", Authorization: "Bearer spoofed" },
    });

    expect(api.requests.at(-1)).toMatchObject({ contentType: "text/plain", authorization: "Bearer token-1" });
  });
});
