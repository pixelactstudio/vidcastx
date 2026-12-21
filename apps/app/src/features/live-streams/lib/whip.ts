/**
 * A minimal WHIP client (RFC 9725) on the browser's own WebRTC: publish a
 * MediaStream to MediaMTX with a publish token from the API.
 *
 * The offer is sent once ICE gathering finishes (no trickle ICE), so a
 * session is a single POST; stopping is a DELETE to the session URL returned
 * in `Location`. The WHIP endpoint is the API's (`/api/v1/whip/:id`, which
 * forwards to the stream's live server), but it speaks WHIP (`application/sdp`
 * and a bearer publish token), not JSON, so this uses `fetch` rather than the
 * typed API client.
 */

/** What `POST /v1/live-streams/:id/publish-token` returns. */
export interface WhipTarget {
  whipUrl: string;
  token: string;
  iceServers: RTCIceServer[];
  /** The most the video may use, in bits per second; the browser's own limit when absent. */
  maxVideoBitrate?: number;
}

export interface WhipSession {
  peerConnection: RTCPeerConnection;
  /** Absolute URL of the WHIP session (DELETE ends it), or null when the server sent none. */
  sessionUrl: string | null;
  /** End the session: close the connection and tell the server. Never throws. */
  stop: () => Promise<void>;
}

/** Thrown when the WHIP server refuses the offer: `status` is its HTTP status. */
export class WhipError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "WhipError";
    this.status = status;
  }
}

export interface WhipDependencies {
  createPeerConnection: (configuration: RTCConfiguration) => RTCPeerConnection;
  fetch: typeof fetch;
  /** The video codecs the browser can send (`RTCRtpSender.getCapabilities("video")?.codecs`). */
  videoCodecs: () => RTCRtpCodec[];
}

/** Longest wait for ICE gathering; what was gathered by then is sent. */
const ICE_GATHERING_TIMEOUT_MS = 5000;

const browserDependencies: WhipDependencies = {
  createPeerConnection: (configuration) => new RTCPeerConnection(configuration),
  fetch: (input, init) => fetch(input, init),
  videoCodecs: () => RTCRtpSender.getCapabilities("video")?.codecs ?? [],
};

function isH264(codec: RTCRtpCodec): boolean {
  return codec.mimeType.toLowerCase() === "video/h264";
}

/**
 * The video codecs in the order to offer them: H.264 first (the live worker
 * decodes it cheaply and every browser has it), then the rest as the browser
 * listed them. Retransmission and FEC entries stay where they are needed.
 */

export function preferH264(codecs: readonly RTCRtpCodec[]): RTCRtpCodec[] {
  return [...codecs.filter((codec) => isH264(codec)), ...codecs.filter((codec) => !isH264(codec))];
}

/** The session URL from a `Location` header, which may be relative to the WHIP endpoint. */
export function resolveSessionUrl(location: string | null, whipUrl: string): string | null {
  if (location === null || location === "") return null;
  return new URL(location, whipUrl).toString();
}

/** Resolve once ICE gathering is complete, or after the timeout. */
function iceGatheringComplete(peerConnection: RTCPeerConnection): Promise<void> {
  if (peerConnection.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      peerConnection.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (peerConnection.iceGatheringState === "complete") done();
    };
    const timer = setTimeout(done, ICE_GATHERING_TIMEOUT_MS);
    peerConnection.addEventListener("icegatheringstatechange", onChange);
  });
}

/**
 * Send every track; video as H.264 when the browser offers it, at the size it
 * was captured. `contentHint = "detail"` makes the browser keep the resolution
 * and give up frame rate when bandwidth is short: by default Chrome starts at a
 * fraction of the capture size and scales up as its estimate grows, and the
 * live ladder (worked out from the first seconds) would be cut for a
 * thumbnail-sized input that changes size under the encoder.
 */
function addTracks(
  peerConnection: RTCPeerConnection,
  stream: MediaStream,
  videoCodecs: RTCRtpCodec[],
  maxVideoBitrate: number | undefined,
): void {
  for (const track of stream.getTracks()) {
    if (track.kind === "video") track.contentHint = "detail";
    const transceiver = peerConnection.addTransceiver(track, {
      direction: "sendonly",
      streams: [stream],
      ...(track.kind === "video" && maxVideoBitrate ? { sendEncodings: [{ maxBitrate: maxVideoBitrate }] } : {}),
    });
    if (track.kind === "video" && videoCodecs.length > 0) transceiver.setCodecPreferences(preferH264(videoCodecs));
  }
}

async function postOffer(deps: WhipDependencies, target: WhipTarget, offer: string): Promise<Response> {
  const response = await deps.fetch(target.whipUrl, {
    method: "POST",
    headers: { "Content-Type": "application/sdp", Authorization: `Bearer ${target.token}` },
    body: offer,
  });
  if (response.status !== 201 && response.status !== 200) {
    const detail = (await response.text()).trim();
    throw new WhipError(response.status, detail === "" ? `WHIP server answered ${String(response.status)}` : detail);
  }
  return response;
}

async function deleteSession(deps: WhipDependencies, sessionUrl: string, token: string): Promise<void> {
  try {
    await deps.fetch(sessionUrl, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  } catch (error) {
    // The connection is already closed; the server notices on its own. Log, do not fail the stop.
    if (!(error instanceof TypeError)) throw error;
    console.error("[whip] Could not end the session on the server", error);
  }
}

/** Publish `stream` to `target`. Resolves once the server has answered and the connection is starting. */
export async function publishWhip(
  stream: MediaStream,
  target: WhipTarget,
  deps: WhipDependencies = browserDependencies,
): Promise<WhipSession> {
  const peerConnection = deps.createPeerConnection({ iceServers: target.iceServers });
  try {
    addTracks(peerConnection, stream, deps.videoCodecs(), target.maxVideoBitrate);
    await peerConnection.setLocalDescription(await peerConnection.createOffer());
    await iceGatheringComplete(peerConnection);
    const offer = peerConnection.localDescription?.sdp ?? "";

    const response = await postOffer(deps, target, offer);
    const sessionUrl = resolveSessionUrl(response.headers.get("Location"), target.whipUrl);
    await peerConnection.setRemoteDescription({ type: "answer", sdp: await response.text() });

    let stopped = false;
    const stop = async () => {
      if (stopped) return;
      stopped = true;
      peerConnection.close();
      if (sessionUrl !== null) await deleteSession(deps, sessionUrl, target.token);
    };
    return { peerConnection, sessionUrl, stop };
  } catch (error) {
    peerConnection.close();
    throw error;
  }
}
