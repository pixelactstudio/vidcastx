/**
 * A WebRTC playback client (WHEP, RFC 9725) on the browser's own `RTCPeerConnection` and `fetch`.
 *
 * The player offers to receive one video and one audio track, waits for its ICE candidates (the
 * VidcastX API does not take trickle ICE), posts the offer to the stream's `webrtcUrl`, applies the
 * answer and waits for the connection. Anything that goes wrong on the way rejects with a
 * `WhepError`, and the player falls back to HLS.
 */

/** Why WebRTC playback could not start. */
export type WhepFailure = "unsupported" | "refused" | "unreachable" | "timeout" | "failed";

export class WhepError extends Error {
  override name = "WhepError";
  readonly failure: WhepFailure;

  constructor(failure: WhepFailure, message: string, options?: ErrorOptions) {
    super(message, options);
    this.failure = failure;
  }
}

/** The parts of `RTCPeerConnection` the client uses (a fake one in tests). */
export interface WhepPeerConnection extends EventTarget {
  readonly connectionState: RTCPeerConnectionState;
  readonly iceGatheringState: RTCIceGatheringState;
  readonly localDescription: RTCSessionDescriptionInit | null;
  addTransceiver: (kind: "audio" | "video", init: RTCRtpTransceiverInit) => unknown;
  createOffer: () => Promise<RTCSessionDescriptionInit>;
  setLocalDescription: (description: RTCSessionDescriptionInit) => Promise<void>;
  setRemoteDescription: (description: RTCSessionDescriptionInit) => Promise<void>;
  close: () => void;
}

/** Where received tracks go: a `MediaStream` in browsers. */
export interface WhepMediaStream {
  addTrack: (track: MediaStreamTrack) => void;
  getTracks: () => MediaStreamTrack[];
}

export interface WhepOptions<S extends WhepMediaStream> {
  /** Cancels the start (a newer load, or the player leaving the page). */
  signal?: AbortSignal;
  /** How long to wait for the connection, offer to media, before giving up. */
  timeoutMs?: number;
  /** How long to gather ICE candidates before sending the offer with those found so far. */
  iceGatheringTimeoutMs?: number;
  /** Called once when an established connection breaks for good (not after `close()`). */
  onDisconnect?: () => void;
  /** Makes the peer connection; defaults to the browser's `RTCPeerConnection`. */
  createPeerConnection?: () => WhepPeerConnection;
  /** Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Makes the stream the received tracks go to (`() => new MediaStream()` in browsers). */
  createStream: () => S;
}

/** A WebRTC playback session: its media and how to end it. */
export interface WhepSession<S extends WhepMediaStream> {
  readonly stream: S;
  /** Ends the session: closes the connection and tells the server (best effort). */
  close: () => void;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_ICE_GATHERING_TIMEOUT_MS = 2000;
/** A `disconnected` connection may come back by itself; after this long it counts as broken. */
const DISCONNECTED_GRACE_MS = 4000;

/** Whether this browser can play over WebRTC at all. */
export function supportsWebRtc(): boolean {
  return typeof RTCPeerConnection === "function" && typeof MediaStream === "function";
}

function defaultPeerConnection(): WhepPeerConnection {
  if (!supportsWebRtc()) throw new WhepError("unsupported", "this browser cannot play over WebRTC");
  return new RTCPeerConnection();
}

/** Resolves once ICE gathering completes, or after `timeoutMs` with what was gathered. */
async function iceGathered(connection: WhepPeerConnection, timeoutMs: number): Promise<void> {
  if (connection.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      connection.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (connection.iceGatheringState === "complete") done();
    };
    const timer = setTimeout(done, timeoutMs);
    connection.addEventListener("icegatheringstatechange", onChange);
  });
}

/** Resolves once the connection is up; rejects when it fails or closes first, or `signal` aborts. */
async function connected(connection: WhepPeerConnection, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (connection.connectionState === "connected") return;
  await new Promise<void>((resolve, reject) => {
    const settle = (error: Error | null) => {
      connection.removeEventListener("connectionstatechange", onChange);
      signal.removeEventListener("abort", onAbort);
      if (error === null) resolve();
      else reject(error);
    };
    const onChange = () => {
      const state = connection.connectionState;
      if (state === "connected") settle(null);
      else if (state === "failed" || state === "closed")
        settle(new WhepError("failed", `the WebRTC connection ${state}`));
    };
    const onAbort = () => {
      const reason: unknown = signal.reason;
      settle(
        reason instanceof Error ? reason : new WhepError("failed", "WebRTC playback was cancelled", { cause: reason }),
      );
    };
    connection.addEventListener("connectionstatechange", onChange);
    signal.addEventListener("abort", onAbort, { once: true });
    // The state may have moved between applying the answer and listening.
    onChange();
  });
}

/** The track a `track` event carries (browsers only: tests' fake connections send none). */
function trackOf(event: Event): MediaStreamTrack | null {
  return typeof RTCTrackEvent === "function" && event instanceof RTCTrackEvent ? event.track : null;
}

/** Posts the offer; returns the answer and the session URL (`Location`, absolute). */
async function exchange(
  url: string,
  offer: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<{ answer: string; sessionUrl: string | null }> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/sdp" },
      body: offer,
      credentials: "omit",
      signal,
    });
  } catch (error) {
    if (error instanceof TypeError)
      throw new WhepError("unreachable", "the WHEP endpoint could not be reached", { cause: error });
    throw error;
  }
  if (response.status !== 201) {
    throw new WhepError("refused", `the WHEP endpoint answered ${String(response.status)}`);
  }
  const location = response.headers.get("location");
  return { answer: await response.text(), sessionUrl: location ? new URL(location, url).href : null };
}

/** Tells the server the session is over; failures only cost the server a timeout. */
function endSession(sessionUrl: string | null, fetchImpl: typeof fetch): void {
  if (sessionUrl === null) return;
  fetchImpl(sessionUrl, { method: "DELETE", credentials: "omit", keepalive: true }).catch((error: unknown) => {
    console.warn("vidcastx-player: could not end the WebRTC session", error);
  });
}

/** Calls `onBroken` once the connection fails, closes, or stays disconnected past the grace period. */
function watchConnection(connection: WhepPeerConnection, onBroken: () => void): () => void {
  let grace: ReturnType<typeof setTimeout> | null = null;
  const clearGrace = () => {
    if (grace !== null) clearTimeout(grace);
    grace = null;
  };
  const onChange = () => {
    const state = connection.connectionState;
    if (state === "connected") {
      clearGrace();
    } else if (state === "disconnected") {
      grace ??= setTimeout(onBroken, DISCONNECTED_GRACE_MS);
    } else if (state === "failed" || state === "closed") {
      clearGrace();
      onBroken();
    }
  };
  connection.addEventListener("connectionstatechange", onChange);
  return () => {
    clearGrace();
    connection.removeEventListener("connectionstatechange", onChange);
  };
}

/**
 * Starts WebRTC playback from a WHEP endpoint. Resolves once media can flow; rejects with a
 * `WhepError` (or the abort reason) and leaves nothing open behind.
 */
export async function startWhep<S extends WhepMediaStream>(
  url: string,
  options: WhepOptions<S>,
): Promise<WhepSession<S>> {
  const fetchImpl = options.fetch ?? fetch;
  const connection = (options.createPeerConnection ?? defaultPeerConnection)();
  const stream = options.createStream();
  connection.addEventListener("track", (event) => {
    const track = trackOf(event);
    if (track) stream.addTrack(track);
  });
  connection.addTransceiver("video", { direction: "recvonly" });
  connection.addTransceiver("audio", { direction: "recvonly" });

  // Every step of the start observes this: the caller's cancel, or the deadline.
  const starting = new AbortController();
  const onCallerAbort = () => {
    starting.abort(options.signal?.reason);
  };
  options.signal?.addEventListener("abort", onCallerAbort, { once: true });
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => {
    starting.abort(new WhepError("timeout", `WebRTC did not connect within ${String(timeoutMs)} ms`));
  }, timeoutMs);
  let sessionUrl: string | null = null;

  try {
    options.signal?.throwIfAborted();
    await connection.setLocalDescription(await connection.createOffer());
    await iceGathered(connection, options.iceGatheringTimeoutMs ?? DEFAULT_ICE_GATHERING_TIMEOUT_MS);
    starting.signal.throwIfAborted();
    const offer = connection.localDescription?.sdp;
    if (!offer) throw new WhepError("failed", "the browser made no SDP offer");
    const exchanged = await exchange(url, offer, fetchImpl, starting.signal);
    sessionUrl = exchanged.sessionUrl;
    await connection.setRemoteDescription({ type: "answer", sdp: exchanged.answer });
    await connected(connection, starting.signal);
  } catch (error) {
    connection.close();
    endSession(sessionUrl, fetchImpl);
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onCallerAbort);
  }

  let closed = false;
  let reported = false;
  const stopWatching = watchConnection(connection, () => {
    if (closed || reported) return;
    reported = true;
    options.onDisconnect?.();
  });
  return {
    stream,
    close() {
      if (closed) return;
      closed = true;
      stopWatching();
      for (const track of stream.getTracks()) track.stop();
      connection.close();
      endSession(sessionUrl, fetchImpl);
    },
  };
}
