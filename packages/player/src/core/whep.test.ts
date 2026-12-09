import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WhepMediaStream, WhepPeerConnection } from "./whep";
import { startWhep, supportsWebRtc, WhepError } from "./whep";

const WHEP = "https://api.example.com/api/v1/playback/pb_live1/whep?token=t";
const SESSION = "https://api.example.com/api/v1/playback/pb_live1/whep/0b6f8c1e-8d4f-4f5e-9a51-3c0f2b7d9e10";
const OFFER = "v=0\r\no=- offer\r\n";
const ANSWER = "v=0\r\no=- answer\r\n";

/** A stand-in for `RTCPeerConnection`: the test moves its states. */
class FakePeerConnection extends EventTarget implements WhepPeerConnection {
  connectionState: RTCPeerConnectionState = "new";
  iceGatheringState: RTCIceGatheringState = "new";
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  readonly transceivers: { kind: string; init: RTCRtpTransceiverInit }[] = [];
  closed = false;
  /** What happens once the answer is applied: connect at once, fail, or nothing (the test decides). */
  onAnswer: "connect" | "fail" | "hang" = "connect";
  /** Whether gathering completes by itself once the offer is set. */
  gathers = true;

  addTransceiver(kind: "audio" | "video", init: RTCRtpTransceiverInit): unknown {
    this.transceivers.push({ kind, init });
    return {};
  }

  createOffer(): Promise<RTCSessionDescriptionInit> {
    return Promise.resolve({ type: "offer", sdp: OFFER });
  }

  setLocalDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.localDescription = description;
    if (this.gathers) {
      queueMicrotask(() => {
        this.iceGatheringState = "complete";
        this.dispatchEvent(new Event("icegatheringstatechange"));
      });
    }
    return Promise.resolve();
  }

  setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = description;
    if (this.onAnswer === "connect") {
      queueMicrotask(() => {
        this.moveTo("connected");
      });
    }
    if (this.onAnswer === "fail") {
      queueMicrotask(() => {
        this.moveTo("failed");
      });
    }
    return Promise.resolve();
  }

  moveTo(state: RTCPeerConnectionState): void {
    this.connectionState = state;
    this.dispatchEvent(new Event("connectionstatechange"));
  }

  close(): void {
    this.closed = true;
  }
}

function fakeStream(): WhepMediaStream & { tracks: MediaStreamTrack[] } {
  const tracks: MediaStreamTrack[] = [];
  return {
    tracks,
    addTrack: (track) => {
      tracks.push(track);
    },
    getTracks: () => tracks,
  };
}

interface Call {
  url: string;
  method: string;
  body: string | null;
  contentType: string | null;
}

/** A fetch that answers the WHEP offer with `answer` and records every request. */
function fakeFetch(answer: () => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: input instanceof Request ? input.url : String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : null,
      contentType: headers.get("content-type"),
    });
    if (init?.method === "DELETE") return Promise.resolve(new Response(null, { status: 204 }));
    init?.signal?.throwIfAborted();
    return Promise.resolve(answer());
  });
  return { calls, fetchImpl };
}

function created(location: string | null = "/api/v1/playback/pb_live1/whep/0b6f8c1e-8d4f-4f5e-9a51-3c0f2b7d9e10") {
  const headers: Record<string, string> = { "content-type": "application/sdp" };
  if (location !== null) headers.location = location;
  return new Response(ANSWER, { status: 201, headers });
}

function start(connection: FakePeerConnection, fetchImpl: typeof fetch, extra: { signal?: AbortSignal } = {}) {
  return startWhep(WHEP, {
    createPeerConnection: () => connection,
    createStream: fakeStream,
    fetch: fetchImpl,
    timeoutMs: 1000,
    iceGatheringTimeoutMs: 50,
    ...extra,
  });
}

/** Lets queued microtasks and pending promise callbacks run. */
async function settle(): Promise<void> {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
}

describe("startWhep", () => {
  it("offers to receive video and audio, posts the offer and applies the answer", async () => {
    const connection = new FakePeerConnection();
    const { calls, fetchImpl } = fakeFetch(() => created());

    const session = await start(connection, fetchImpl);

    expect(connection.transceivers).toEqual([
      { kind: "video", init: { direction: "recvonly" } },
      { kind: "audio", init: { direction: "recvonly" } },
    ]);
    expect(calls).toEqual([{ url: WHEP, method: "POST", body: OFFER, contentType: "application/sdp" }]);
    expect(connection.remoteDescription).toEqual({ type: "answer", sdp: ANSWER });
    expect(session.stream.getTracks()).toEqual([]);
    expect(connection.closed).toBe(false);
  });

  it("ends the session at its Location (resolved against the endpoint) when closed, once", async () => {
    const connection = new FakePeerConnection();
    const { calls, fetchImpl } = fakeFetch(() => created());
    const session = await start(connection, fetchImpl);

    session.close();
    session.close();
    await settle();

    expect(connection.closed).toBe(true);
    expect(calls.filter((call) => call.method === "DELETE")).toEqual([
      { url: SESSION, method: "DELETE", body: null, contentType: null },
    ]);
  });

  it("sends the offer after the gathering timeout when gathering never completes", async () => {
    const connection = new FakePeerConnection();
    connection.gathers = false;
    const { calls, fetchImpl } = fakeFetch(() => created());

    await start(connection, fetchImpl);

    expect(calls).toHaveLength(1);
  });

  it("does not wait for gathering that is already complete, nor for a connection already up", async () => {
    const connection = new FakePeerConnection();
    connection.gathers = false;
    connection.iceGatheringState = "complete";
    connection.onAnswer = "hang";
    connection.connectionState = "connected";
    const { fetchImpl } = fakeFetch(() => created());

    await expect(start(connection, fetchImpl)).resolves.toBeDefined();
  });

  it("rejects as refused when the endpoint does not answer 201, and closes the connection", async () => {
    const connection = new FakePeerConnection();
    const { fetchImpl } = fakeFetch(() => Response.json({ error: "WebRTC playback is not enabled" }, { status: 404 }));

    const error = await start(connection, fetchImpl).catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(WhepError);
    expect(error).toMatchObject({ failure: "refused" });
    expect(connection.closed).toBe(true);
  });

  it("rejects as unreachable when the request itself fails (network, CORS, blocked)", async () => {
    const connection = new FakePeerConnection();
    const { fetchImpl } = fakeFetch(() => {
      throw new TypeError("Failed to fetch");
    });

    await expect(start(connection, fetchImpl)).rejects.toMatchObject({ failure: "unreachable" });
    expect(connection.closed).toBe(true);
  });

  it("passes other fetch errors through", async () => {
    const connection = new FakePeerConnection();
    const boom = new RangeError("boom");
    const { fetchImpl } = fakeFetch(() => {
      throw boom;
    });

    await expect(start(connection, fetchImpl)).rejects.toBe(boom);
  });

  it("rejects when the connection fails, and ends the session it opened", async () => {
    const connection = new FakePeerConnection();
    connection.onAnswer = "fail";
    const { calls, fetchImpl } = fakeFetch(() => created());

    await expect(start(connection, fetchImpl)).rejects.toMatchObject({ failure: "failed" });
    await settle();

    expect(connection.closed).toBe(true);
    expect(calls.map((call) => call.method)).toEqual(["POST", "DELETE"]);
  });

  it("rejects when the browser made no offer", async () => {
    const connection = new FakePeerConnection();
    connection.setLocalDescription = () => Promise.resolve();
    connection.iceGatheringState = "complete";
    const { fetchImpl } = fakeFetch(() => created());

    await expect(start(connection, fetchImpl)).rejects.toMatchObject({ failure: "failed" });
  });

  it("works without a Location (nothing to end)", async () => {
    const connection = new FakePeerConnection();
    const { calls, fetchImpl } = fakeFetch(() => created(null));

    const session = await start(connection, fetchImpl);
    session.close();
    await settle();

    expect(calls.map((call) => call.method)).toEqual(["POST"]);
  });

  describe("with fake timers", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("gives up with a timeout when the connection never comes up", async () => {
      const connection = new FakePeerConnection();
      connection.onAnswer = "hang";
      const { calls, fetchImpl } = fakeFetch(() => created());

      const started = start(connection, fetchImpl).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(1000);

      expect(await started).toMatchObject({ failure: "timeout" });
      expect(connection.closed).toBe(true);
      expect(calls.map((call) => call.method)).toEqual(["POST", "DELETE"]);
    });

    it("reports a connection that breaks after it was up: at once when failed, after a grace when disconnected", async () => {
      const connection = new FakePeerConnection();
      const { fetchImpl } = fakeFetch(() => created());
      const onDisconnect = vi.fn();
      const startedSession = startWhep(WHEP, {
        createPeerConnection: () => connection,
        createStream: fakeStream,
        fetch: fetchImpl,
        iceGatheringTimeoutMs: 50,
        onDisconnect,
      });
      await vi.advanceTimersByTimeAsync(0);
      const session = await startedSession;

      connection.moveTo("disconnected");
      await vi.advanceTimersByTimeAsync(2000);
      connection.moveTo("connected");
      await vi.advanceTimersByTimeAsync(5000);
      expect(onDisconnect).not.toHaveBeenCalled();

      connection.moveTo("disconnected");
      await vi.advanceTimersByTimeAsync(4000);
      expect(onDisconnect).toHaveBeenCalledTimes(1);

      connection.moveTo("failed");
      expect(onDisconnect).toHaveBeenCalledTimes(1);
      session.close();
    });

    it("reports a failed connection at once, and nothing after close", async () => {
      const connection = new FakePeerConnection();
      const { fetchImpl } = fakeFetch(() => created());
      const onDisconnect = vi.fn();
      const startedSession = startWhep(WHEP, {
        createPeerConnection: () => connection,
        createStream: fakeStream,
        fetch: fetchImpl,
        onDisconnect,
      });
      await vi.advanceTimersByTimeAsync(0);
      const session = await startedSession;

      connection.moveTo("failed");
      expect(onDisconnect).toHaveBeenCalledTimes(1);

      const second = new FakePeerConnection();
      const secondDisconnect = vi.fn();
      const secondStarted = startWhep(WHEP, {
        createPeerConnection: () => second,
        createStream: fakeStream,
        fetch: fetchImpl,
        onDisconnect: secondDisconnect,
      });
      await vi.advanceTimersByTimeAsync(0);
      (await secondStarted).close();
      second.moveTo("closed");
      expect(secondDisconnect).not.toHaveBeenCalled();
      session.close();
    });
  });

  it("stops at once when the caller aborts, before or during the start", async () => {
    const before = new AbortController();
    const newerLoad = new DOMException("newer load", "AbortError");
    before.abort(newerLoad);
    const first = new FakePeerConnection();
    const { calls, fetchImpl } = fakeFetch(() => created());

    await expect(start(first, fetchImpl, { signal: before.signal })).rejects.toBe(newerLoad);
    expect(first.closed).toBe(true);
    expect(calls).toHaveLength(0);

    const during = new AbortController();
    const second = new FakePeerConnection();
    second.onAnswer = "hang";
    const started = start(second, fetchImpl, { signal: during.signal });
    await settle();
    const leftPage = new DOMException("left the page", "AbortError");
    during.abort(leftPage);

    await expect(started).rejects.toBe(leftPage);
    expect(second.closed).toBe(true);
  });

  it("rejects with a WhepError when the caller aborts with a reason that is not an Error", async () => {
    const during = new AbortController();
    const connection = new FakePeerConnection();
    connection.onAnswer = "hang";
    const { fetchImpl } = fakeFetch(() => created());
    const started = start(connection, fetchImpl, { signal: during.signal });
    // Abort while it waits for the connection, after the answer is applied.
    await vi.waitFor(() => {
      expect(connection.remoteDescription).not.toBeNull();
    });
    during.abort("gone");

    await expect(started).rejects.toMatchObject({ failure: "failed", cause: "gone" });
  });
});

describe("supportsWebRtc", () => {
  it("is false where there is no RTCPeerConnection (Node)", () => {
    expect(supportsWebRtc()).toBe(false);
  });
});
