import { useCallback, useEffect, useRef, useState } from "react";

import type { WhipSession, WhipTarget } from "#app/features/live-streams/lib/whip";
import { publishWhip, WhipError } from "#app/features/live-streams/lib/whip";

/** Where the picture comes from. */
export type BroadcastSource = "camera" | "screen";

/**
 * - `off`: no camera or screen yet
 * - `ready`: the source is captured and previewed, not sent
 * - `connecting`: asking the server, or the WebRTC connection is starting
 * - `live`: the connection is up and media is flowing to the server
 * - `failed`: the last attempt failed (`error` says why); the source stays captured
 */
export type BroadcastPhase = "off" | "ready" | "connecting" | "live" | "failed";

/** The capture the live worker's ladder handles best: 720p30 (it scales down, never up). */
const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  audio: { echoCancellation: true, noiseSuppression: true },
};

function stopTracks(stream: MediaStream | null): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

/** The screen, with the microphone added when the user allows it (a screen share alone is often silent). */
async function captureScreen(): Promise<MediaStream> {
  const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: false });
  try {
    const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
    return new MediaStream([...screen.getVideoTracks(), ...microphone.getAudioTracks()]);
  } catch (error) {
    // No microphone, or the user said no: share the screen without sound.
    if (!(error instanceof DOMException)) throw error;
    console.warn("[broadcast] Sharing the screen without a microphone", error);
    return screen;
  }
}

/** A message for the user from a capture or WHIP failure. */
export function broadcastErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return "The browser was not allowed to use the camera, microphone or screen.";
    if (error.name === "NotFoundError") return "No camera or microphone was found.";
    if (error.name === "NotReadableError") return "The camera or microphone is in use by another application.";
    return error.message;
  }
  if (error instanceof WhipError) {
    if (error.status === 401) return "The live server refused the publish token. Is the stream already live?";
    return `The live server refused the stream (${String(error.status)}): ${error.message}`;
  }
  if (error instanceof TypeError) return "Could not reach the live server. Check that its WebRTC port is open.";
  return error instanceof Error ? error.message : "Something went wrong";
}

/**
 * Capture a camera or screen in the browser and publish it over WHIP.
 * `requestTarget` gets a fresh publish token each time the user goes live.
 * Everything is released when the component unmounts.
 */
export function useWhipBroadcast(requestTarget: () => Promise<WhipTarget>) {
  const [media, setMedia] = useState<MediaStream | null>(null);
  const [phase, setPhase] = useState<BroadcastPhase>("off");
  const [error, setError] = useState<string | null>(null);
  const mediaRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<WhipSession | null>(null);

  const fail = useCallback((cause: unknown) => {
    console.error("[broadcast] Failed", cause);
    setError(broadcastErrorMessage(cause));
    setPhase("failed");
  }, []);

  const endSession = useCallback(async () => {
    const session = sessionRef.current;
    sessionRef.current = null;
    await session?.stop();
  }, []);

  const capture = useCallback(
    async (source: BroadcastSource) => {
      setError(null);
      try {
        const stream =
          source === "camera" ? await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS) : await captureScreen();
        stopTracks(mediaRef.current);
        mediaRef.current = stream;
        setMedia(stream);
        setPhase(sessionRef.current === null ? "ready" : "live");
        // Replace what is being sent without reconnecting.
        await replaceSentTracks(sessionRef.current, stream);
      } catch (error_) {
        fail(error_);
      }
    },
    [fail],
  );

  const goLive = useCallback(async () => {
    const stream = mediaRef.current;
    if (stream === null) return;
    setError(null);
    setPhase("connecting");
    try {
      const session = await publishWhip(stream, await requestTarget());
      sessionRef.current = session;
      session.peerConnection.addEventListener("connectionstatechange", () => {
        if (sessionRef.current !== session) return;
        const state = session.peerConnection.connectionState;
        if (state === "connected") setPhase("live");
        if (state === "failed") {
          void endSession();
          fail(new Error("The connection to the live server was lost."));
        }
      });
      if (session.peerConnection.connectionState === "connected") setPhase("live");
    } catch (error_) {
      fail(error_);
    }
  }, [requestTarget, endSession, fail]);

  const stop = useCallback(async () => {
    await endSession();
    setPhase(mediaRef.current === null ? "off" : "ready");
  }, [endSession]);

  useEffect(
    () => () => {
      void sessionRef.current?.stop();
      sessionRef.current = null;
      stopTracks(mediaRef.current);
      mediaRef.current = null;
    },
    [],
  );

  return { media, phase, error, capture, goLive, stop };
}

/** Swap the camera for the screen (or back) on a running session: same senders, new tracks. */
async function replaceSentTracks(session: WhipSession | null, stream: MediaStream): Promise<void> {
  if (session === null) return;
  for (const sender of session.peerConnection.getSenders()) {
    const kind = sender.track?.kind;
    const replacement = stream.getTracks().find((track) => track.kind === kind) ?? null;
    if (kind !== undefined) await sender.replaceTrack(replacement);
  }
}
