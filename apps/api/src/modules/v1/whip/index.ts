import { env } from "@server/env";
import { authorizeBrowserPublish } from "@server/live/ingest-auth";
import { ingestServerOf } from "@server/live/placement";
import { WHEP_SESSION_ID } from "@server/live/whep";
import { endWhipSession, sendWhipOffer } from "@server/live/whip";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";

const LiveStreamParams = t.Object({ liveStreamId: t.String({ pattern: "^ls_[0-9A-Za-z]{21}$" }) });
const WhipSessionParams = t.Object({
  liveStreamId: t.String({ pattern: "^ls_[0-9A-Za-z]{21}$" }),
  sessionId: t.String({ pattern: WHEP_SESSION_ID.source }),
});
// An SDP offer with every ICE candidate gathered is a few kilobytes; MediaMTX takes up to 64 KiB.
const WhipOfferBody = t.String({ minLength: 1, maxLength: 65_536, description: "The SDP offer (`application/sdp`)" });
const RETRY_AFTER_SECONDS = "1";
const WHIP_PATH = /^\/api\/v1\/whip\/ls_[0-9A-Za-z]{21}$/;
const WHIP_SESSION_PATH = /^\/api\/v1\/whip\/ls_[0-9A-Za-z]{21}\/[0-9a-f-]+$/;

/** The WHIP endpoint of a live stream: WHIP clients post their offer there with the publish token. */
export function whipUrl(liveStreamId: string): string {
  return `${env.API_PUBLIC_URL}/api/v1/whip/${encodeURIComponent(liveStreamId)}`;
}

function whipSessionUrl(liveStreamId: string, sessionId: string): string {
  return `${whipUrl(liveStreamId)}/${encodeURIComponent(sessionId)}`;
}

/** The token is bearer-only (no cookie), so any origin may send it: every response allows them all. */
function errorResponse(code: number, error: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error }, { status: code, headers: { "access-control-allow-origin": "*", ...headers } });
}

function bearerToken(authorization: string | null): string {
  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  return match?.[1] ?? "";
}

/** The internal WebRTC address of the stream's own ingest server; null when it offers no WebRTC. */
async function webrtcBaseOf(liveStreamId: string): Promise<string | null> {
  const [stream] = await db
    .select({ ingestServerId: liveStreams.ingestServerId })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  return stream ? ingestServerOf(stream).webrtcUrl : null;
}

/**
 * Answers the browser preflight of `POST /whip/:id` and `DELETE /whip/:id/:sessionId` for any
 * origin: WHIP clients on any site send `Authorization` and `application/sdp`, and the app-wide CORS
 * policy would refuse every origin it does not trust. Runs as an `onRequest` hook (see `app.ts`).
 */
export function answerWhipPreflight({ request }: { request: Request }): Response | undefined {
  if (request.method !== "OPTIONS") return undefined;
  const pathname = new URL(request.url).pathname;
  let methods: string | null = null;
  if (WHIP_PATH.test(pathname)) methods = "POST, OPTIONS";
  else if (WHIP_SESSION_PATH.test(pathname)) methods = "DELETE, OPTIONS";
  if (methods === null) return undefined;
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": methods,
      "access-control-allow-headers": "Content-Type, Authorization",
      "access-control-max-age": "86400",
    },
  });
}

/**
 * Going live over WebRTC (WHIP) through the API (`live/whip.ts`): a publish token, never the
 * stream key, and the offer goes to the stream's own ingest server.
 */
export const whipController = new Elysia({ prefix: "/whip", name: "whip-controller" })
  .post(
    "/:liveStreamId",
    async function offerWebrtcPublish({ params, body, request }) {
      const token = bearerToken(request.headers.get("authorization"));
      const decision = await authorizeBrowserPublish(params.liveStreamId, token);
      if (!decision.allowed) return errorResponse(decision.status, decision.error);

      const baseUrl = await webrtcBaseOf(params.liveStreamId);
      if (baseUrl === null) return errorResponse(404, "This server does not take WebRTC publishing");
      const result = await sendWhipOffer({ baseUrl, streamId: params.liveStreamId, token, sdp: body });
      if (!result.ok) {
        const headers: Record<string, string> = result.code === 503 ? { "retry-after": RETRY_AFTER_SECONDS } : {};
        return errorResponse(result.code, result.error, headers);
      }
      return new Response(result.answer, {
        status: 201,
        headers: {
          "content-type": "application/sdp",
          location: whipSessionUrl(params.liveStreamId, result.sessionId),
          "cache-control": "no-store",
          "access-control-allow-origin": "*",
          "access-control-expose-headers": "Location",
        },
      });
    },
    {
      params: LiveStreamParams,
      // The offer is `application/sdp`: read it as text whatever the label.
      parse: "text",
      body: WhipOfferBody,
      detail: operation("Live Streams", "Go live over WebRTC (WHIP)", {
        auth: "public",
        description:
          "Publish to a `standard` live stream over WebRTC (WHIP, RFC 9725), from a browser or any WHIP client, with a publish token from `POST /api/v1/live-streams/{id}/publish-token` as `Authorization: Bearer` (never the stream key). Post an SDP offer (`Content-Type: application/sdp`) with its ICE candidates gathered; get the SDP answer and, in `Location`, the session URL to `DELETE` to stop. Trickle ICE (`PATCH`) is not supported. The media flows over UDP straight to the stream's own live server; the session starts like an encoder's, so recording, simulcast, DVR, live captions and low latency apply.",
        responses: {
          201: { description: "The SDP answer (`application/sdp`); `Location` names the session" },
          400: { description: "Invalid SDP offer" },
          401: { description: "Missing, invalid or expired publish token (or the stream key was reset)" },
          403: { description: "The stream cannot go live: disabled, already live, passthrough, or live is off" },
          404: { description: "The stream's live server does not take WebRTC" },
          503: { description: "The live server could not be reached; retry" },
        },
      }),
    },
  )
  .delete(
    "/:liveStreamId/:sessionId",
    async function endWebrtcPublish({ params }) {
      // The session ID is the secret MediaMTX named the session with: it alone may end it, so a publisher
      // whose token has expired since going live can still stop.
      const baseUrl = await webrtcBaseOf(params.liveStreamId);
      const ended = baseUrl !== null && (await endWhipSession(baseUrl, params.liveStreamId, params.sessionId));
      if (!ended) return errorResponse(404, "WebRTC session not found");
      return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*" } });
    },
    {
      params: WhipSessionParams,
      detail: operation("Live Streams", "Stop a WebRTC (WHIP) publish", {
        auth: "public",
        description:
          "Ends a WebRTC publish started with `POST /api/v1/whip/{liveStreamId}`: the URL is that response's `Location`. The session also ends when the publisher's connection goes away. Either way the encoder has left, as when an RTMP encoder disconnects.",
        responses: {
          204: { description: "The session ended" },
          404: { description: "Unknown or already ended session" },
        },
      }),
    },
  );
