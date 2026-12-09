import { createMediaMtxClient, ingestProtocol, MediaMtxError } from "@server/live/mediamtx";
import { afterEach, describe, expect, it, vi } from "vitest";

const BASE = "http://mediamtx:9997";

interface Call {
  method: string;
  url: string;
}

/** Answer each request from `routes` (by method and path), recording it. */
function stubFetch(routes: Record<string, () => Response>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url: input });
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
      }),
    });

    expect(await client.getPath("live/ls_V1StGXR8Z5jdHi6BmyT2a")).toEqual({
      name: "live/ls_V1StGXR8Z5jdHi6BmyT2a",
      online: true,
      onlineSince: new Date("2026-12-09T10:00:00Z"),
      source: { type: "rtmpConn", id: "a1b2" },
    });
  });

  it("falls back to the older ready fields", async () => {
    stubFetch({ "GET /v3/paths/get/live/x": json({ name: "live/x", ready: false, readyTime: null, source: null }) });

    expect(await client.getPath("live/x")).toEqual({ name: "live/x", online: false, onlineSince: null, source: null });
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
