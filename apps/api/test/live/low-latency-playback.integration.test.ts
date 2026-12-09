import type { IngestServer } from "@server/live/ingest-servers";
/** Low-Latency HLS playback (L9): a `latency: low` session plays from MediaMTX through the API. */
import { app } from "@server/app";
import { moveLiveStream } from "@server/live/lifecycle";
import { setLowLatencyOrigin } from "@server/live/low-latency-origin";
import { liveSettings } from "@server/live/settings";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import { useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";
import { FakeLiveWorker } from "./fake-live-worker";
import { FakeMediaMtxHls } from "./fake-mediamtx-hls";
import { insertLiveStream, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const API = "http://localhost:4001/api/v1/playback";
const READ_SECRET = "s".repeat(40);
const PREFIX = "1a2b3c4d5e6f";

const worker = new FakeLiveWorker();
const mediaMtx = new FakeMediaMtxHls();
beforeAll(async () => {
  await worker.start();
  await mediaMtx.start();
  setLowLatencyOrigin(mediaMtx.baseUrl);
});
afterAll(async () => {
  await worker.stop();
  await mediaMtx.stop();
  setLowLatencyOrigin(null);
});
beforeEach(() => {
  liveSettings.readSecret = READ_SECRET;
});

/** The master playlist a low-latency standard session writes: the renditions it publishes into MediaMTX. */
const WORKER_MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=2928000,FRAME-RATE=30
720p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1528000,FRAME-RATE=30
480p.m3u8
`;

/** MediaMTX's multivariant playlist of one path: its video, and its audio as a rendition. */
function multivariant(resolution: string, bandwidth: number): string {
  return `#EXTM3U
#EXT-X-VERSION:9
#EXT-X-INDEPENDENT-SEGMENTS

#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="audio2",AUTOSELECT=YES,DEFAULT=YES,URI="audio2_stream.m3u8"

#EXT-X-STREAM-INF:BANDWIDTH=${String(bandwidth)},AVERAGE-BANDWIDTH=${String(bandwidth - 100_000)},CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=${resolution},FRAME-RATE=30.000,AUDIO="audio"
video1_stream.m3u8
`;
}

/** MediaMTX's LL-HLS media playlist: one segment, two parts of the next and a preload hint. */
const MEDIA = `#EXTM3U
#EXT-X-VERSION:9
#EXT-X-TARGETDURATION:2
#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES,PART-HOLD-BACK=0.50000,CAN-SKIP-UNTIL=12.00000
#EXT-X-PART-INF:PART-TARGET=0.20000
#EXT-X-MEDIA-SEQUENCE:11
#EXT-X-MAP:URI="${PREFIX}_video1_init.mp4"
#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:10.000Z
#EXTINF:2.00000,
${PREFIX}_video1_seg11.mp4
#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:12.000Z
#EXT-X-PART:DURATION=0.20000,URI="${PREFIX}_video1_part60.mp4",INDEPENDENT=YES
#EXT-X-PART:DURATION=0.20000,URI="${PREFIX}_video1_part61.mp4"
#EXT-X-PRELOAD-HINT:TYPE=PART,URI="${PREFIX}_video1_part62.mp4"
`;

const PART_BYTES = Buffer.from("moof-mdat-of-a-part");

function get(path: string, method = "GET"): Promise<Response> {
  return app.handle(new Request(`${API}/${path}`, { method, headers: { origin: "https://player.example" } }));
}

/** An active stream whose open session runs at `latency`, in `mode`, with its output in place. */
async function activeStream(options: {
  latency?: "standard" | "low";
  mode?: "standard" | "passthrough";
  visibility?: "public" | "private";
  dvrWindowSeconds?: number;
  ingestServerId?: string;
}) {
  const { latency = "low", mode = "standard", visibility = "public", dvrWindowSeconds = 0, ingestServerId } = options;
  const session = await createSession();
  const stream = await insertLiveStream(session.orgId, {
    visibility,
    mode,
    latency,
    dvrWindowSeconds,
    ...(ingestServerId === undefined ? {} : { ingestServerId }),
    name: "Launch day",
  });
  const connected = await moveLiveStream(stream.id, "connected");
  if (!connected.ok || !connected.openedSession) throw new Error("the fixture stream did not connect");
  const active = await moveLiveStream(stream.id, "active");
  if (!active.ok) throw new Error("the fixture stream did not go active");
  const sessionId = connected.openedSession.id;

  if (mode === "passthrough") {
    worker.playlist(stream.id, "index.m3u8", "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=6000000\nsource.m3u8\n");
    mediaMtx.playlist(`live/${stream.id}`, "index.m3u8", multivariant("1920x1080", 5_000_000));
    mediaMtx.playlist(`live/${stream.id}`, "video1_stream.m3u8", MEDIA);
  } else {
    worker.playlist(stream.id, "index.m3u8", WORKER_MASTER);
    mediaMtx.playlist(`live/${stream.id}/720p`, "index.m3u8", multivariant("1280x720", 3_000_000));
    mediaMtx.playlist(`live/${stream.id}/480p`, "index.m3u8", multivariant("854x480", 1_500_000));
    mediaMtx.playlist(`live/${stream.id}/720p`, "video1_stream.m3u8", MEDIA);
    mediaMtx.file(`live/${stream.id}/720p`, `${PREFIX}_video1_part61.mp4`, PART_BYTES);
  }
  await worker.own(stream.id);
  return { stream, sessionId, playbackId: stream.playbackId };
}

describe("low-latency metadata", () => {
  it("tells players the session is low latency while it plays", async () => {
    const { playbackId } = await activeStream({});

    const body: unknown = await (await get(playbackId)).json();

    expect(body).toMatchObject({ live: true, liveStatus: "active", liveLatency: "low" });
  });

  it("follows the open session's latency, not the stream's current setting", async () => {
    const { stream, playbackId } = await activeStream({});
    await db.update(liveStreams).set({ latency: "standard" }).where(eq(liveStreams.id, stream.id));

    const body: unknown = await (await get(playbackId)).json();

    expect(body).toMatchObject({ liveLatency: "low" });
  });

  it("is standard for a standard-latency session", async () => {
    const { playbackId } = await activeStream({ latency: "standard" });

    const body: unknown = await (await get(playbackId)).json();

    expect(body).toMatchObject({ liveLatency: "standard" });
  });
});

describe("low-latency master playlist", () => {
  it("lists every rendition from MediaMTX, sharing the first one's audio, all pointing back at the API", async () => {
    const { stream, playbackId } = await activeStream({});

    const res = await get(`${playbackId}/master.m3u8`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=1");
    const body = await res.text();
    expect(body).toBe(
      [
        "#EXTM3U",
        "#EXT-X-VERSION:9",
        "#EXT-X-INDEPENDENT-SEGMENTS",
        `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="audio2",AUTOSELECT=YES,DEFAULT=YES,URI="${API}/${playbackId}/ll/720p/audio2_stream.m3u8"`,
        `#EXT-X-STREAM-INF:BANDWIDTH=3000000,AVERAGE-BANDWIDTH=2900000,CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=1280x720,FRAME-RATE=30.000,AUDIO="audio"`,
        `${API}/${playbackId}/ll/720p/video1_stream.m3u8`,
        `#EXT-X-STREAM-INF:BANDWIDTH=1500000,AVERAGE-BANDWIDTH=1400000,CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=854x480,FRAME-RATE=30.000,AUDIO="audio"`,
        `${API}/${playbackId}/ll/480p/video1_stream.m3u8`,
        "",
      ].join("\n"),
    );
    expect(body).not.toContain(mediaMtx.baseUrl);
    expect(body).not.toContain(stream.id);
    // MediaMTX is read as its CDN, with the read secret.
    const asked = mediaMtx.requestsFor(`live/${stream.id}/720p`, "index.m3u8");
    expect(asked.at(-1)?.authorization).toBe(`Bearer ${READ_SECRET}`);
  });

  it("packages a passthrough session from the encoder's own path (option B)", async () => {
    const { stream, playbackId } = await activeStream({ mode: "passthrough" });

    const body = await (await get(`${playbackId}/master.m3u8`)).text();

    expect(body).toContain(`\n${API}/${playbackId}/ll/source/video1_stream.m3u8\n`);
    expect(body).toContain("RESOLUTION=1920x1080");
    expect(mediaMtx.requestsFor(`live/${stream.id}`, "index.m3u8")).not.toHaveLength(0);
  });

  it("carries a signed stream's token on every playlist, never cached", async () => {
    const { playbackId } = await activeStream({ visibility: "private" });
    const { token } = await signPlaybackToken(playbackId, 600);
    const query = `?token=${encodeURIComponent(token)}`;

    const res = await get(`${playbackId}/master.m3u8${query}`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await res.text();
    expect(body).toContain(`URI="${API}/${playbackId}/ll/720p/audio2_stream.m3u8${query}"`);
    expect(body).toContain(`\n${API}/${playbackId}/ll/480p/video1_stream.m3u8${query}\n`);
  });

  it("answers 503 with Retry-After while MediaMTX has no output for a rendition yet", async () => {
    const { stream, playbackId } = await activeStream({});
    mediaMtx.playlist(`live/${stream.id}/480p`, "index.m3u8", "", 404);

    const res = await get(`${playbackId}/master.m3u8`);

    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("1");
  });
});

describe("low-latency media playlists", () => {
  it("passes blocking reloads through and points every file at the session's segment route", async () => {
    const { stream, playbackId, sessionId } = await activeStream({});

    const res = await get(`${playbackId}/ll/720p/video1_stream.m3u8?_HLS_msn=12&_HLS_part=1`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/vnd.apple.mpegurl");
    // A blocking reload's answer only depends on its URL: a shared cache may keep it briefly.
    expect(res.headers.get("cache-control")).toBe("public, max-age=6");
    const asked = mediaMtx.requestsFor(`live/${stream.id}/720p`, "video1_stream.m3u8").at(-1);
    expect(asked?.query.toString()).toBe("_HLS_msn=12&_HLS_part=1");
    expect(asked?.authorization).toBe(`Bearer ${READ_SECRET}`);

    const body = await res.text();
    const file = (name: string) =>
      `${API}/${playbackId}/segments/public/${sessionId}/720p-${PREFIX}_video1_${name}.mp4`;
    expect(body).toContain(`#EXT-X-MAP:URI="${file("init")}"`);
    expect(body).toContain(`\n${file("seg11")}\n`);
    expect(body).toContain(`#EXT-X-PART:DURATION=0.20000,URI="${file("part60")}",INDEPENDENT=YES`);
    expect(body).toContain(`#EXT-X-PRELOAD-HINT:TYPE=PART,URI="${file("part62")}"`);
    expect(body).toContain("#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES,PART-HOLD-BACK=0.50000");
    expect(body).toContain("#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:12.000Z");
  });

  it("passes a delta update through, and lets a plain reload reach the origin every time", async () => {
    const { stream, playbackId } = await activeStream({});

    const res = await get(`${playbackId}/ll/720p/video1_stream.m3u8?_HLS_skip=YES`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-cache");
    const asked = mediaMtx.requestsFor(`live/${stream.id}/720p`, "video1_stream.m3u8").at(-1);
    expect(asked?.query.toString()).toBe("_HLS_skip=YES");
  });

  it("refuses malformed reload parameters without asking MediaMTX, and passes its 400 on", async () => {
    const { stream, playbackId } = await activeStream({});
    const path = `live/${stream.id}/720p`;
    const before = mediaMtx.requestsFor(path, "video1_stream.m3u8").length;

    for (const query of ["_HLS_msn=x", "_HLS_part=1", "_HLS_msn=1&_HLS_part=-1", "_HLS_skip=NO"]) {
      expect((await get(`${playbackId}/ll/720p/video1_stream.m3u8?${query}`)).status).toBe(400);
    }
    expect(mediaMtx.requestsFor(path, "video1_stream.m3u8")).toHaveLength(before);

    mediaMtx.playlist(path, "audio2_stream.m3u8", "", 400);
    expect((await get(`${playbackId}/ll/720p/audio2_stream.m3u8?_HLS_msn=99999`)).status).toBe(400);
  });

  it("answers 404 for files that are not a rendition's media playlist, and for standard-latency sessions", async () => {
    const { playbackId } = await activeStream({});
    expect((await get(`${playbackId}/ll/720p/index.m3u8`)).status).toBe(404);
    expect((await get(`${playbackId}/ll/..%2F720p/video1_stream.m3u8`)).status).toBe(404);
    expect((await get(`${playbackId}/ll/720P/video1_stream.m3u8`)).status).toBe(404);

    const standard = await activeStream({ latency: "standard" });
    expect((await get(`${standard.playbackId}/ll/720p/video1_stream.m3u8`)).status).toBe(404);
  });

  it("carries a signed stream's token on every file, never cached", async () => {
    const { playbackId, sessionId } = await activeStream({ visibility: "private" });
    const { token } = await signPlaybackToken(playbackId, 600);
    const query = `?token=${encodeURIComponent(token)}`;

    const res = await get(`${playbackId}/ll/720p/video1_stream.m3u8${query}&_HLS_msn=12&_HLS_part=1`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await res.text();
    expect(body).toContain(
      `${API}/${playbackId}/segments/signed/${sessionId}/720p-${PREFIX}_video1_part61.mp4${query}`,
    );
    expect((await get(`${playbackId}/ll/720p/video1_stream.m3u8`)).status).toBe(401);
  });
});

describe("low-latency files", () => {
  it("streams a part from MediaMTX, cached as immutable", async () => {
    const { stream, playbackId, sessionId } = await activeStream({});

    const res = await get(`${playbackId}/segments/public/${sessionId}/720p-${PREFIX}_video1_part61.mp4`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(Buffer.from(await res.arrayBuffer())).toEqual(PART_BYTES);
    const asked = mediaMtx.requestsFor(`live/${stream.id}/720p`, `${PREFIX}_video1_part61.mp4`).at(-1);
    expect(asked?.authorization).toBe(`Bearer ${READ_SECRET}`);
  });

  it("refuses files of another session, of a standard session, or not named like MediaMTX's", async () => {
    const { playbackId, sessionId } = await activeStream({});
    const other = await activeStream({ latency: "standard" });

    expect((await get(`${playbackId}/segments/public/lss_other/720p-${PREFIX}_video1_part61.mp4`)).status).toBe(404);
    expect((await get(`${playbackId}/segments/public/${sessionId}/720p-${PREFIX}_video1_part61.ts`)).status).toBe(404);
    expect((await get(`${playbackId}/segments/public/${sessionId}/720p-../secret.mp4`)).status).toBe(404);
    expect(
      (await get(`${other.playbackId}/segments/public/${other.sessionId}/720p-${PREFIX}_video1_part61.mp4`)).status,
    ).toBe(404);
  });

  it("answers 503 when MediaMTX cannot be read (no read secret configured)", async () => {
    const { playbackId, sessionId } = await activeStream({});
    liveSettings.readSecret = undefined;

    const res = await get(`${playbackId}/segments/public/${sessionId}/720p-${PREFIX}_video1_part61.mp4`);

    expect(res.status).toBe(503);
  });
});

/** The live worker's copy of the DVR window of 720p's video: segments 8 to 11 (11 is also on MediaMTX). */
const ARCHIVE_INDEX = `#EXTM3U
#EXT-X-MEDIA-SEQUENCE:8
#EXT-X-MAP:URI="${PREFIX}_video1_init.mp4"
#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:04.000Z
#EXTINF:2.00000,
${PREFIX}_video1_seg8.mp4
#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:06.000Z
#EXTINF:2.00000,
${PREFIX}_video1_seg9.mp4
#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:08.000Z
#EXTINF:2.00000,
${PREFIX}_video1_seg10.mp4
#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:10.000Z
#EXTINF:2.00000,
${PREFIX}_video1_seg11.mp4
`;

describe("low latency with a DVR window", () => {
  it("lists the worker's copy of the window behind MediaMTX's live edge, served whole", async () => {
    const { stream, playbackId, sessionId } = await activeStream({ dvrWindowSeconds: 60 });
    worker.playlist(stream.id, "ll-720p-video1_stream.m3u8", ARCHIVE_INDEX);

    const res = await get(`${playbackId}/ll/720p/video1_stream.m3u8?_HLS_msn=12&_HLS_part=1&_HLS_skip=YES`);

    expect(res.status).toBe(200);
    const body = await res.text();
    const url = (name: string) => `${API}/${playbackId}/segments/public/${sessionId}/720p-${PREFIX}_video1_${name}.mp4`;
    const lines = body.split("\n");
    expect(lines).toContain("#EXT-X-MEDIA-SEQUENCE:8");
    // The window, oldest first, then MediaMTX's edge with its parts and preload hint.
    expect(lines.filter((line) => line.startsWith("http"))).toEqual(
      ["seg8", "seg9", "seg10", "seg11"].map((name) => url(name)),
    );
    expect(body).toContain("#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:04.000Z");
    expect(body).toContain(`#EXT-X-PRELOAD-HINT:TYPE=PART,URI="${url("part62")}"`);
    // A skipped playlist could not carry the window: delta updates are off, and never asked of MediaMTX.
    expect(body).toContain("#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES,PART-HOLD-BACK=0.50000\n");
    const [request] = mediaMtx.requestsFor(`live/${stream.id}/720p`, "video1_stream.m3u8").slice(-1);
    expect(request?.query.get("_HLS_msn")).toBe("12");
    expect(request?.query.has("_HLS_skip")).toBe(false);
  });

  it("keeps the list within the stream's window", async () => {
    const { stream, playbackId } = await activeStream({ dvrWindowSeconds: 6 });
    worker.playlist(stream.id, "ll-720p-video1_stream.m3u8", ARCHIVE_INDEX);

    const body = await (await get(`${playbackId}/ll/720p/video1_stream.m3u8`)).text();

    // MediaMTX's 2 s and two of the worker's segments: 6 s.
    expect(body).toContain("#EXT-X-MEDIA-SEQUENCE:9");
    expect(body).not.toContain("_seg8.mp4");
  });

  it("serves MediaMTX's playlist alone until the worker has a copy", async () => {
    const { playbackId } = await activeStream({ dvrWindowSeconds: 60 });

    const body = await (await get(`${playbackId}/ll/720p/video1_stream.m3u8`)).text();

    expect(body).toContain("#EXT-X-MEDIA-SEQUENCE:11");
    expect(body).not.toContain("CAN-SKIP-UNTIL");
  });

  it("serves a segment MediaMTX no longer holds from the worker's copy, under the same URL", async () => {
    const { stream, playbackId, sessionId } = await activeStream({ dvrWindowSeconds: 60 });
    const bytes = Buffer.from("moof-mdat-of-segment-8");
    worker.segment(stream.id, `720p-${PREFIX}_video1_seg8.mp4`, bytes);

    const res = await get(`${playbackId}/segments/public/${sessionId}/720p-${PREFIX}_video1_seg8.mp4`);

    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer())).toEqual(bytes);
    expect(res.headers.get("cache-control")).toContain("immutable");
    // MediaMTX was asked first.
    expect(mediaMtx.requestsFor(`live/${stream.id}/720p`, `${PREFIX}_video1_seg8.mp4`)).toHaveLength(1);
  });

  it("does not look for a copy without a DVR window", async () => {
    const { stream, playbackId, sessionId } = await activeStream({});
    worker.segment(stream.id, `720p-${PREFIX}_video1_seg8.mp4`, Buffer.from("old"));

    const res = await get(`${playbackId}/segments/public/${sessionId}/720p-${PREFIX}_video1_seg8.mp4`);

    expect(res.status).toBe(404);
  });

  it("does not serve the worker's index as a rendition playlist", async () => {
    const { stream, playbackId } = await activeStream({ dvrWindowSeconds: 60 });
    worker.playlist(stream.id, "ll-720p-video1_stream.m3u8", ARCHIVE_INDEX);

    expect((await get(`${playbackId}/ll-720p-video1_stream.m3u8`)).status).toBe(404);
  });
});

/** An ingest server whose Low-Latency HLS is at `hlsUrl`. */
function ingestServer(id: string, hlsUrl: string): IngestServer {
  const { port } = new URL(hlsUrl);
  return {
    id,
    rtmp: `rtmp://${id}.example.com:1935`,
    rtmps: null,
    srt: `srt://${id}.example.com:8890`,
    apiUrl: `http://${id}:9997`,
    rtsp: { host: id, port: 8554 },
    hls: { url: hlsUrl, port: Number(port) },
    webrtcUrl: null,
    down: false,
  };
}

describe("low latency on several ingest servers", () => {
  const servers = [...liveSettings.ingestServers];
  const second = new FakeMediaMtxHls();

  beforeAll(async () => {
    await second.start();
  });
  afterAll(async () => {
    await second.stop();
    liveSettings.ingestServers = servers;
    setLowLatencyOrigin(mediaMtx.baseUrl);
  });

  it("reads a session's LL-HLS from the MediaMTX of its own ingest server", async () => {
    liveSettings.ingestServers = [ingestServer("eu-1", mediaMtx.baseUrl), ingestServer("eu-2", second.baseUrl)];
    setLowLatencyOrigin(null);
    const { stream, playbackId, sessionId } = await activeStream({ ingestServerId: "eu-2" });
    // Only the second server has the stream.
    second.playlist(`live/${stream.id}/720p`, "index.m3u8", multivariant("1280x720", 3_000_000));
    second.playlist(`live/${stream.id}/480p`, "index.m3u8", multivariant("854x480", 1_500_000));
    second.playlist(`live/${stream.id}/720p`, "video1_stream.m3u8", MEDIA);
    second.file(`live/${stream.id}/720p`, `${PREFIX}_video1_part61.mp4`, PART_BYTES);
    mediaMtx.playlist(`live/${stream.id}/720p`, "index.m3u8", "", 404);
    mediaMtx.playlist(`live/${stream.id}/480p`, "index.m3u8", "", 404);
    mediaMtx.playlist(`live/${stream.id}/720p`, "video1_stream.m3u8", "", 404);

    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);
    expect((await get(`${playbackId}/ll/720p/video1_stream.m3u8`)).status).toBe(200);
    const part = await get(`${playbackId}/segments/public/${sessionId}/720p-${PREFIX}_video1_part61.mp4`);
    expect(part.status).toBe(200);
    expect(Buffer.from(await part.arrayBuffer())).toEqual(PART_BYTES);
    expect(second.requestsFor(`live/${stream.id}/720p`, "video1_stream.m3u8")).toHaveLength(1);
  });
});
