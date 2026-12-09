import type { IngestServer } from "@server/live/ingest-servers";
import {
  chooseIngestServer,
  defaultIngestServer,
  IngestServersSchema,
  serverOfStream,
} from "@server/live/ingest-servers";
import { describe, expect, it } from "vitest";

function server(id: string, down = false): IngestServer {
  return {
    id,
    rtmp: `rtmp://${id}.example.com:1935`,
    rtmps: null,
    srt: `srt://${id}.example.com:8890`,
    apiUrl: `http://${id}:9997`,
    rtsp: { host: id, port: 8554 },
    hls: { url: `http://${id}:8888`, port: 8888 },
    webrtcUrl: null,
    down,
  };
}

const A = server("a");
const B = server("b");
const C = server("c");

describe("LIVE_INGEST_SERVERS", () => {
  it("reads a JSON array of servers, with the default ports", () => {
    const parsed = IngestServersSchema.parse(
      JSON.stringify([
        {
          id: "eu-1",
          internalHost: "10.0.0.11",
          rtmpUrl: "rtmp://eu-1.example.com:1935/",
          srtUrl: "srt://eu-1.example.com:8890",
        },
        {
          id: "eu-2",
          internalHost: "mediamtx-b",
          rtmpUrl: "rtmp://eu-2.example.com:1935",
          rtmpsUrl: "rtmps://eu-2.example.com:1936",
          srtUrl: "srt://eu-2.example.com:8890",
          rtspPort: 18_554,
          apiPort: 19_997,
          hlsPort: 18_888,
          webrtcPort: 18_889,
          down: true,
        },
      ]),
    );

    expect(parsed).toEqual([
      {
        id: "eu-1",
        rtmp: "rtmp://eu-1.example.com:1935",
        rtmps: null,
        srt: "srt://eu-1.example.com:8890",
        apiUrl: "http://10.0.0.11:9997",
        rtsp: { host: "10.0.0.11", port: 8554 },
        hls: { url: "http://10.0.0.11:8888", port: 8888 },
        webrtcUrl: null,
        down: false,
      },
      {
        id: "eu-2",
        rtmp: "rtmp://eu-2.example.com:1935",
        rtmps: "rtmps://eu-2.example.com:1936",
        srt: "srt://eu-2.example.com:8890",
        apiUrl: "http://mediamtx-b:19997",
        rtsp: { host: "mediamtx-b", port: 18_554 },
        hls: { url: "http://mediamtx-b:18888", port: 18_888 },
        webrtcUrl: "http://mediamtx-b:18889",
        down: true,
      },
    ]);
  });

  it("refuses bad JSON, an empty list, duplicate IDs, unknown keys and wrong protocols", () => {
    const valid = { id: "a", internalHost: "a", rtmpUrl: "rtmp://a:1935", srtUrl: "srt://a:8890" };
    const bad = [
      "not json",
      "[]",
      JSON.stringify([valid, valid]),
      JSON.stringify([{ ...valid, region: "eu" }]),
      JSON.stringify([{ ...valid, rtmpUrl: "http://a:1935" }]),
      JSON.stringify([{ ...valid, id: "Has Spaces" }]),
      JSON.stringify([{ ...valid, internalHost: "a/b" }]),
    ];
    for (const value of bad) expect(IngestServersSchema.safeParse(value).success, value).toBe(false);
  });

  it("without it, an install has one `default` server whose host the worker knows", () => {
    expect(
      defaultIngestServer({
        apiUrl: "http://mediamtx:9997/",
        rtmp: "rtmp://live.example.com:1935",
        rtmps: null,
        srt: "srt://live.example.com:8890",
        hlsUrl: "http://mediamtx:8888/",
        webrtcUrl: "http://mediamtx:8889/",
      }),
    ).toEqual({
      id: "default",
      rtmp: "rtmp://live.example.com:1935",
      rtmps: null,
      srt: "srt://live.example.com:8890",
      apiUrl: "http://mediamtx:9997",
      rtsp: null,
      hls: { url: "http://mediamtx:8888", port: 8888 },
      webrtcUrl: "http://mediamtx:8889",
      down: false,
    });
  });
});

describe("defaultIngestServer", () => {
  it("falls back to the mediamtx service's HLS server when MEDIAMTX_HLS_URL is missing or does not parse", () => {
    const addresses = {
      apiUrl: "http://mediamtx:9997",
      rtmp: "rtmp://live.example.com:1935",
      rtmps: null,
      srt: "srt://live.example.com:8890",
      webrtcUrl: null,
    };
    // The API reference export runs without validating the environment: the variable may be unset.
    for (const hlsUrl of [undefined, "", "not a url"]) {
      expect(defaultIngestServer({ ...addresses, hlsUrl }).hls, String(hlsUrl)).toEqual({
        url: "http://mediamtx:8888",
        port: 8888,
      });
    }
    expect(defaultIngestServer({ ...addresses, hlsUrl: "http://hls.internal:18888" }).hls).toEqual({
      url: "http://hls.internal:18888",
      port: 18_888,
    });
  });
});

describe("chooseIngestServer", () => {
  it("picks the server with the fewest streams", () => {
    expect(
      chooseIngestServer(
        [A, B, C],
        new Map([
          ["a", 3],
          ["b", 1],
          ["c", 2],
        ]),
        new Set(),
      ).id,
    ).toBe("b");
  });

  it("breaks ties by configuration order, so equal servers fill in turn", () => {
    expect(chooseIngestServer([A, B], new Map(), new Set()).id).toBe("a");
    expect(chooseIngestServer([A, B], new Map([["a", 1]]), new Set()).id).toBe("b");
    expect(
      chooseIngestServer(
        [A, B],
        new Map([
          ["a", 1],
          ["b", 1],
        ]),
        new Set(),
      ).id,
    ).toBe("a");
  });

  it("skips servers marked down and servers the cron could not reach", () => {
    const load = new Map([
      ["b", 5],
      ["c", 9],
    ]);
    expect(chooseIngestServer([server("a", true), B, C], load, new Set()).id).toBe("b");
    expect(chooseIngestServer([A, B, C], load, new Set(["a", "b"])).id).toBe("c");
  });

  it("still places a stream when every server is down", () => {
    expect(chooseIngestServer([A, B], new Map([["a", 2]]), new Set(["a", "b"])).id).toBe("b");
    expect(chooseIngestServer([server("a", true), server("b", true)], new Map([["a", 2]]), new Set()).id).toBe("b");
  });
});

describe("serverOfStream", () => {
  it("is the stream's own server while it is configured, down or not", () => {
    expect(serverOfStream({ ingestServerId: "b" }, [A, B]).id).toBe("b");
    expect(serverOfStream({ ingestServerId: "b" }, [A, server("b", true)]).id).toBe("b");
  });

  it("reads as the first server that is up for a stream not placed yet, or on a removed server", () => {
    expect(serverOfStream({ ingestServerId: null }, [A, B]).id).toBe("a");
    expect(serverOfStream({ ingestServerId: "gone" }, [server("a", true), B]).id).toBe("b");
  });
});
