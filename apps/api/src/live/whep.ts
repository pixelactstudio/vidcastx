import { webrtcPath } from "./ingest";

/**
 * WebRTC playback (WHEP, RFC 9725) through the API. Players post their SDP offer to
 * `POST /api/v1/playback/:playbackId/whep`; the API checks the playback ID and its token, then
 * forwards the offer to MediaMTX's WebRTC listener on the internal network and hands back the
 * answer. Only the media itself (ICE over UDP) goes straight between the viewer and MediaMTX.
 *
 * Why a proxy rather than MediaMTX's own address in front of viewers:
 * - viewers only ever see the playback ID, never the stream ID MediaMTX names paths with;
 * - the handshake rides on the API's HTTPS address, so no second certificate is needed for
 *   MediaMTX, and a page served over HTTPS may call it;
 * - the playback token is checked twice: here, and by MediaMTX through `POST /internal/live/auth`
 *   (the viewer's credentials travel along as the playback ID and the token).
 *
 * Viewers read `webrtc/<id>`, which MediaMTX fills on demand with the encoder's video and the
 * audio as Opus (`mediamtx.yml`). The answer carries MediaMTX's ICE candidates; players send
 * their offer with every candidate gathered, so trickle ICE (PATCH) is not needed.
 */

/** Session IDs are the secret UUID in MediaMTX's `Location`; it alone can end the session. */
export const WHEP_SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** MediaMTX starts the relay on the first viewer: allow for that, but not forever. */
const OFFER_TIMEOUT_MS = 15_000;
const DELETE_TIMEOUT_MS = 5000;

/** What the viewer hands over, and whom MediaMTX should see. */
export interface WhepOffer {
  /** MediaMTX's internal WHEP address (no trailing slash). */
  baseUrl: string;
  streamId: string;
  playbackId: string;
  /** The playback token of a signed stream; absent for a public one. */
  token: string | undefined;
  /** The SDP offer. */
  sdp: string;
}

export type WhepOfferResult =
  | { ok: true; answer: string; sessionId: string }
  | { ok: false; code: 400 | 403 | 404 | 503; error: string };

const UNAVAILABLE = { ok: false as const, code: 503 as const, error: "WebRTC playback is unavailable; play over HLS" };

/** The session ID at the end of MediaMTX's `Location` (`/webrtc/<id>/whep/<uuid>`), if it is one. */
export function sessionIdFromLocation(location: string | null): string | null {
  if (location === null) return null;
  const last = new URL(location, "http://mediamtx").pathname.split("/").at(-1) ?? "";
  return WHEP_SESSION_ID.test(last) ? last : null;
}

/** HTTP Basic credentials: the playback ID as the user, the token (or nothing) as the password. */
function viewerCredentials(playbackId: string, token: string | undefined): string {
  return `Basic ${Buffer.from(`${playbackId}:${token ?? ""}`).toString("base64")}`;
}

/** Whether a failed `fetch` was MediaMTX being out of reach or too slow, rather than a bug. */
export function isUnreachable(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof DOMException && error.name === "TimeoutError");
}

/** Map MediaMTX's refusal to what the viewer is told. */
function refusal(status: number): WhepOfferResult {
  if (status === 400) return { ok: false, code: 400, error: "Invalid SDP offer" };
  if (status === 401 || status === 403) return { ok: false, code: 403, error: "WebRTC playback is not allowed" };
  if (status === 404) return { ok: false, code: 404, error: "The live stream is not live" };
  return UNAVAILABLE;
}

/** Forward a viewer's offer to MediaMTX and return its answer and the session to end it with. */
export async function sendWhepOffer(offer: WhepOffer): Promise<WhepOfferResult> {
  let response: Response;
  try {
    response = await fetch(`${offer.baseUrl}/${webrtcPath(offer.streamId)}/whep`, {
      method: "POST",
      headers: {
        "content-type": "application/sdp",
        authorization: viewerCredentials(offer.playbackId, offer.token),
      },
      body: offer.sdp,
      redirect: "manual",
      signal: AbortSignal.timeout(OFFER_TIMEOUT_MS),
    });
  } catch (error) {
    if (!isUnreachable(error)) throw error;
    console.error(`[live] WHEP offer for ${offer.streamId} did not reach MediaMTX`, error);
    return UNAVAILABLE;
  }

  if (response.status !== 201) {
    // MediaMTX's reason (JSON `error`) is for the logs only.
    const reason = await response.text();
    console.warn(`[live] MediaMTX refused a WHEP offer for ${offer.streamId}: ${String(response.status)} ${reason}`);
    return refusal(response.status);
  }
  const sessionId = sessionIdFromLocation(response.headers.get("location"));
  const answer = await response.text();
  if (sessionId === null || answer === "") {
    console.error(`[live] MediaMTX answered a WHEP offer for ${offer.streamId} without a session or an SDP answer`);
    return UNAVAILABLE;
  }
  return { ok: true, answer, sessionId };
}

/**
 * End a viewer's WebRTC session. MediaMTX identifies it by the session's secret alone. Returns false
 * when MediaMTX does not know it (already gone).
 */
export async function endWhepSession(baseUrl: string, streamId: string, sessionId: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/${webrtcPath(streamId)}/whep/${sessionId}`, {
      method: "DELETE",
      redirect: "manual",
      signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
    });
    await response.body?.cancel();
    return response.ok;
  } catch (error) {
    if (!isUnreachable(error)) throw error;
    // MediaMTX closes the session by itself once the viewer's connection is gone.
    console.warn(`[live] Could not end WHEP session of ${streamId} on MediaMTX`, error);
    return false;
  }
}
