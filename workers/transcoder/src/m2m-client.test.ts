import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MachineApiError, MachineClient } from "@vidcastx/m2m";

const config = { apiUrl: "http://api.test", clientId: "worker-x", clientSecret: "shh" };

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return Response.json(body, init);
}

function urlOf(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

const isTokenCall = ([input]: Parameters<typeof fetch>) => urlOf(input).endsWith("/token");

/** Replies to the token endpoint with a valid grant and to everything else with `{ ok: true }`. */
function respondNormally(input: Parameters<typeof fetch>[0]): Promise<Response> {
  return Promise.resolve(
    urlOf(input).endsWith("/token")
      ? jsonResponse({ access_token: "tok", expires_in: 3600 })
      : jsonResponse({ ok: true }),
  );
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("MachineClient", () => {
  it("exchanges credentials for a token and sends it as a bearer header", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "tok-1", expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({ success: true }));

    const result: unknown = await new MachineClient(config).request("/api/internal/ping");

    expect(result).toEqual({ success: true });
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0] ?? [];
    expect(tokenUrl).toBe("http://api.test/api/internal/token");
    expect(tokenInit?.body).toBe(JSON.stringify({ clientId: "worker-x", clientSecret: "shh" }));
    const headers = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(headers.get("authorization")).toBe("Bearer tok-1");
  });

  it("reuses a token until it is about to expire", async () => {
    fetchMock.mockImplementation(respondNormally);
    const client = new MachineClient(config);

    await client.request("/a");
    await client.request("/b");

    expect(fetchMock.mock.calls.filter((call) => isTokenCall(call))).toHaveLength(1);
  });

  it("shares one token exchange between concurrent requests", async () => {
    fetchMock.mockImplementation(respondNormally);
    const client = new MachineClient(config);

    await Promise.all([client.request("/a"), client.request("/b"), client.request("/c")]);

    expect(fetchMock.mock.calls.filter((call) => isTokenCall(call))).toHaveLength(1);
  });

  it.each([
    ["a missing access_token", { expires_in: 3600 }],
    ["a non-string access_token", { access_token: 42, expires_in: 3600 }],
    ["a missing expiry", { access_token: "tok" }],
    ["a non-positive expiry", { access_token: "tok", expires_in: 0 }],
    ["a non-object body", "token"],
  ])("rejects a token response with %s", async (_label, body) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(body));

    await expect(new MachineClient(config).request("/a")).rejects.toThrow("Unexpected token response");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails with the status when authentication is refused", async () => {
    fetchMock.mockResolvedValueOnce(new Response("nope", { status: 401 }));

    await expect(new MachineClient(config).request("/a")).rejects.toThrow("Failed to authenticate worker-x: 401");
  });

  it("surfaces API errors with the endpoint and status", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "tok", expires_in: 3600 }))
      .mockResolvedValueOnce(new Response("boom", { status: 500 }));

    await expect(new MachineClient(config).request("/api/x")).rejects.toThrow("/api/x: 500 boom");
  });

  it("throws a typed error carrying the HTTP status so callers can react to it", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "tok", expires_in: 3600 }))
      .mockResolvedValueOnce(new Response("conflict", { status: 409 }));

    const error = await new MachineClient(config).request("/api/x").catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(MachineApiError);
    expect(error instanceof MachineApiError && error.status).toBe(409);
  });
});
