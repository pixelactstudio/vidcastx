import { livePath } from "./ingest";
import { isUnreachable, sessionIdFromLocation } from "./whep";

/**
 * Going live from the browser (WHIP, RFC 9725) through the API, the publishing twin of `whep.ts`.
 * A WHIP client posts its SDP offer to `POST /api/v1/whip/:liveStreamId` with
 * `Authorization: Bearer <publish token>`; the API checks the token, then forwards the offer to the
 * WebRTC listener of the stream's own ingest server (`webrtcUrl`, internal network) and hands back
 * the answer. Only the media (ICE over UDP) goes straight between the browser and MediaMTX.
 *
 * Going through the API rather than MediaMTX's own address means one WebRTC listener per server for
 * both directions, kept on the internal network; the handshake rides on the API's HTTPS address (no
 * certificate for MediaMTX); and the stream goes to its own server whatever the browser was told.
 * MediaMTX checks the token again through `POST /internal/live/auth` (the bearer token travels along).
 *
 * The offer carries every ICE candidate gathered, so trickle ICE (PATCH) is not needed.
 */

/** MediaMTX answers at once (no relay to start, unlike WHEP); allow for a busy server. */
const OFFER_TIMEOUT_MS = 15_000;
const DELETE_TIMEOUT_MS = 5000;

export interface WhipOffer {
  /** MediaMTX's internal WebRTC address (no trailing slash). */
  baseUrl: string;
  streamId: string;
  /** The publish token, already checked by the API; MediaMTX's auth hook checks it again. */
  token: string;
  /** The SDP offer. */
  sdp: string;
}

export type WhipOfferResult =
  | { ok: true; answer: string; sessionId: string }
  | { ok: false; code: 400 | 403 | 503; error: string };

const UNAVAILABLE = {
  ok: false as const,
  code: 503 as const,
  error: "The live server could not be reached; try again",
};

/** Map MediaMTX's refusal to what the publisher is told (the API's own checks ran first). */
function refusal(status: number): WhipOfferResult {
  if (status === 400) return { ok: false, code: 400, error: "Invalid SDP offer" };
  // The stream changed between the API's checks and MediaMTX's (it went live from another encoder, …).
  if (status === 401 || status === 403) return { ok: false, code: 403, error: "The live stream cannot go live now" };
  return UNAVAILABLE;
}

/** Forward a publisher's offer to MediaMTX and return its answer and the session to end it with. */
export async function sendWhipOffer(offer: WhipOffer): Promise<WhipOfferResult> {
  let response: Response;
  try {
    response = await fetch(`${offer.baseUrl}/${livePath(offer.streamId)}/whip`, {
      method: "POST",
      headers: { "content-type": "application/sdp", authorization: `Bearer ${offer.token}` },
      body: offer.sdp,
      redirect: "manual",
      signal: AbortSignal.timeout(OFFER_TIMEOUT_MS),
    });
  } catch (error) {
    if (!isUnreachable(error)) throw error;
    console.error(`[live] WHIP offer for ${offer.streamId} did not reach MediaMTX`, error);
    return UNAVAILABLE;
  }

  if (response.status !== 201) {
    // MediaMTX's reason (JSON `error`) is for the logs only.
    const reason = await response.text();
    console.warn(`[live] MediaMTX refused a WHIP offer for ${offer.streamId}: ${String(response.status)} ${reason}`);
    return refusal(response.status);
  }
  const sessionId = sessionIdFromLocation(response.headers.get("location"));
  const answer = await response.text();
  if (sessionId === null || answer === "") {
    console.error(`[live] MediaMTX answered a WHIP offer for ${offer.streamId} without a session or an SDP answer`);
    return UNAVAILABLE;
  }
  return { ok: true, answer, sessionId };
}

/**
 * End a publisher's WebRTC session (the encoder leaving, as with RTMP). MediaMTX identifies it by the
 * session's secret alone. Returns false when MediaMTX does not know it (already gone).
 */
export async function endWhipSession(baseUrl: string, streamId: string, sessionId: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/${livePath(streamId)}/whip/${sessionId}`, {
      method: "DELETE",
      redirect: "manual",
      signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
    });
    await response.body?.cancel();
    return response.ok;
  } catch (error) {
    if (!isUnreachable(error)) throw error;
    // MediaMTX closes the session by itself once the browser's connection is gone.
    console.warn(`[live] Could not end WHIP session of ${streamId} on MediaMTX`, error);
    return false;
  }
}
