import { createMediaMtxClient, ingestProtocol, MediaMtxError } from "@server/live/mediamtx";
import { afterEach, describe, expect, it, vi } from "vitest";

const BASE = "http://mediamtx:9997";

interface Call {
  method: string;
  url: string;
  body: string | null;
  authorization: string | null;
}

/** Answer each request from `routes` (by method and path), recording it. */
function stubFetch(routes: Record<string, () => Response>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const authorization = new Headers(init?.headers).get("authorization");
    calls.push({ method, url: input, body: typeof init?.body === "string" ? init.body : null, authorization });
    const route = routes[`${method} ${input.slice(BASE.length)}`];
    return Promise.resolve(route ? route() : new Response("not found", { status: 404 }));
  });
  return calls;
}

const json = (body: unknown) => () => Response.json(body);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MediaMTX control API client", () => {
  const client = createMediaMtxClient(BASE);

  it("sends the API's credentials on every call when it has them (LIVE-05)", async () => {
    const calls = stubFetch({ "GET /v3/paths/get/live/x": json({ name: "live/x", online: false, source: null }) });
    const authed = createMediaMtxClient(BASE, { user: "vidcastx-api", password: "secret" });

    await authed.getPath("live/x");
    await client.getPath("live/x");

    expect(calls.map((call) => call.authorization)).toEqual([
      `Basic ${Buffer.from("vidcastx-api:secret").toString("base64")}`,
      null,
    ]);
  });

  it("reads a path's online state, start time and publisher", async () => {
    stubFetch({
      "GET /v3/paths/get/live/ls_V1StGXR8Z5jdHi6BmyT2a": json({
        name: "live/ls_V1StGXR8Z5jdHi6BmyT2a",
        online: true,
        onlineTime: "2026-12-09T10:00:00Z",
        ready: true,
        readyTime: "2026-12-09T10:00:00Z",
        source: { type: "rtmpConn", id: "a1b2" },
        readers: [],
        inboundFramesInError: 3,
      }),
    });

    expect(await client.getPath("live/ls_V1StGXR8Z5jdHi6BmyT2a")).toEqual({
      name: "live/ls_V1StGXR8Z5jdHi6BmyT2a",
      online: true,
      onlineSince: new Date("2026-12-09T10:00:00Z"),
      readers: 0,
      framesInError: 3,
      source: { type: "rtmpConn", id: "a1b2" },
    });
  });

  it("falls back to the older ready fields", async () => {
    stubFetch({ "GET /v3/paths/get/live/x": json({ name: "live/x", ready: false, readyTime: null, source: null }) });

    expect(await client.getPath("live/x")).toEqual({
      name: "live/x",
      online: false,
      onlineSince: null,
      source: null,
      readers: 0,
      framesInError: null,
    });
  });

  it("answers null for a path MediaMTX does not have", async () => {
    stubFetch({});

    expect(await client.getPath("live/x")).toBeNull();
  });

  it("lists every page of paths", async () => {
    const calls = stubFetch({
      "GET /v3/paths/list?itemsPerPage=500&page=0": json({
        pageCount: 2,
        items: [{ name: "live/a", online: true, source: { type: "srtConn", id: "1" } }],
      }),
      "GET /v3/paths/list?itemsPerPage=500&page=1": json({ pageCount: 2, items: [{ name: "live/b", online: false }] }),
    });

    const paths = await client.listPaths();

    expect(paths.map((path) => [path.name, path.online])).toEqual([
      ["live/a", true],
      ["live/b", false],
    ]);
    expect(calls).toHaveLength(2);
  });

  it("kicks a publisher through the endpoint of its protocol", async () => {
    const calls = stubFetch({
      "POST /v3/rtmp/conns/kick/c1": () => new Response(null, { status: 200 }),
      "POST /v3/srt/conns/kick/c2": () => new Response(null, { status: 200 }),
    });

    await client.kick({ type: "rtmpConn", id: "c1" });
    await client.kick({ type: "srtConn", id: "c2" });
    // Already gone: not an error.
    await client.kick({ type: "rtmpsConn", id: "c3" });

    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `POST ${BASE}/v3/rtmp/conns/kick/c1`,
      `POST ${BASE}/v3/srt/conns/kick/c2`,
      `POST ${BASE}/v3/rtmps/conns/kick/c3`,
    ]);
  });

  it("turns recording on for one path with a configuration of its own, and off by deleting it", async () => {
    const calls = stubFetch({
      "POST /v3/config/paths/replace/live/ls_a": () => new Response(null, { status: 200 }),
      "DELETE /v3/config/paths/delete/live/ls_a": () => new Response(null, { status: 200 }),
    });

    await client.startRecording("live/ls_a");
    await client.stopRecording("live/ls_a");
    // No configuration (any more): already off.
    await client.stopRecording("live/ls_b");

    expect(calls.map((call) => [call.method, call.url, call.body])).toEqual([
      ["POST", `${BASE}/v3/config/paths/replace/live/ls_a`, JSON.stringify({ record: true })],
      ["DELETE", `${BASE}/v3/config/paths/delete/live/ls_a`, null],
      ["DELETE", `${BASE}/v3/config/paths/delete/live/ls_b`, null],
    ]);
  });

  it("fails when MediaMTX refuses the recording configuration", async () => {
    stubFetch({ "POST /v3/config/paths/replace/live/ls_a": () => new Response("invalid", { status: 400 }) });

    await expect(client.startRecording("live/ls_a")).rejects.toBeInstanceOf(MediaMtxError);
  });

  it("lists the live paths with a recording configuration, not the patterns", async () => {
    stubFetch({
      "GET /v3/config/paths/list?itemsPerPage=500&page=0": json({
        pageCount: 2,
        items: [{ name: "~^live/ls_[0-9A-Za-z]{21}$" }, { name: "live/ls_a" }],
      }),
      "GET /v3/config/paths/list?itemsPerPage=500&page=1": json({ pageCount: 2, items: [{ name: "live/ls_b" }] }),
    });

    expect(await client.listRecordingPaths()).toEqual(["live/ls_a", "live/ls_b"]);
  });

  it("refuses to kick a source it has no endpoint for", async () => {
    stubFetch({});

    await expect(client.kick({ type: "rtspSource", id: "x" })).rejects.toBeInstanceOf(MediaMtxError);
  });

  it("turns network failures, error statuses and unexpected bodies into MediaMtxError", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    await expect(client.listPaths()).rejects.toBeInstanceOf(MediaMtxError);

    stubFetch({ "GET /v3/paths/list?itemsPerPage=500&page=0": () => new Response("boom", { status: 500 }) });
    await expect(client.listPaths()).rejects.toBeInstanceOf(MediaMtxError);

    stubFetch({ "GET /v3/paths/get/live/x": json({ unexpected: true }) });
    await expect(client.getPath("live/x")).rejects.toBeInstanceOf(MediaMtxError);
  });
});

describe("ingestProtocol", () => {
  it("names the protocol of each publisher MediaMTX reports", () => {
    expect(ingestProtocol({ type: "rtmpConn", id: "1" })).toBe("rtmp");
    expect(ingestProtocol({ type: "rtmpsConn", id: "1" })).toBe("rtmp");
    expect(ingestProtocol({ type: "srtConn", id: "1" })).toBe("srt");
    expect(ingestProtocol({ type: "webRTCSession", id: "1" })).toBe("webrtc");
    expect(ingestProtocol({ type: "rtspSession", id: "1" })).toBe("rtsp");
  });

  it("has none without a publisher or for a source type it does not know", () => {
    expect(ingestProtocol(null)).toBeUndefined();
    expect(ingestProtocol({ type: "hlsSource", id: "1" })).toBeUndefined();
  });
});
