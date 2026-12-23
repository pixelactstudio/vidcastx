import { useCallback, useEffect, useRef, useState } from "react";

import type { Composer } from "#app/features/live-streams/lib/compose";
import type { WhipSession, WhipTarget } from "#app/features/live-streams/lib/whip";
import type { BroadcastQuality } from "#app/features/live-streams/utils/broadcast-quality";
import { composeScreenAndCamera } from "#app/features/live-streams/lib/compose";
import { publishWhip, WhipError } from "#app/features/live-streams/lib/whip";

/** Where the picture comes from: `both` is the screen with the camera in a corner. */
export type BroadcastSource = "camera" | "screen" | "both";

/**
 * - `off`: no camera or screen yet
 * - `ready`: the source is captured and previewed, not sent
 * - `connecting`: asking the server, or the WebRTC connection is starting
 * - `live`: the connection is up and media is flowing to the server
 * - `failed`: the last attempt failed (`error` says why); the source stays captured
 */
export type BroadcastPhase = "off" | "ready" | "connecting" | "live" | "failed";

export interface CaptureSettings {
  /** Empty: the browser's default device. */
  cameraId: string;
  microphoneId: string;
  quality: BroadcastQuality;
}

/** What is captured right now, in the browser's own names for it. */
export interface Captured {
  /** The stream that is previewed and sent. */
  media: MediaStream;
  source: BroadcastSource;
  camera: string | null;
  microphone: string | null;
  screen: string | null;
  size: { width: number; height: number; frameRate: number | null } | null;
}

interface Devices {
  user: MediaStream | null;
  screen: MediaStream | null;
  composer: Composer | null;
}

const NO_DEVICES: Devices = { user: null, screen: null, composer: null };

function stopTracks(stream: MediaStream | null): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

/** Release what `next` does not reuse. */
function release(previous: Devices, next: Devices): void {
  previous.composer?.stop();
  if (previous.user !== next.user) stopTracks(previous.user);
  if (previous.screen !== next.screen) stopTracks(previous.screen);
}

function audioConstraints(microphoneId: string): MediaTrackConstraints {
  return {
    echoCancellation: true,
    noiseSuppression: true,
    ...(microphoneId ? { deviceId: { exact: microphoneId } } : {}),
  };
}

function videoConstraints({ cameraId, quality }: CaptureSettings): MediaTrackConstraints {
  return {
    width: { ideal: quality.width },
    height: { ideal: quality.height },
    frameRate: { ideal: 30 },
    ...(cameraId ? { deviceId: { exact: cameraId } } : {}),
  };
}

/** The screen's microphone, when the user allows one (a screen share alone is often silent). */
async function captureMicrophone(microphoneId: string): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: audioConstraints(microphoneId) });
  } catch (error) {
    // No microphone, or the user said no: share the screen without sound.
    if (!(error instanceof DOMException)) throw error;
    console.warn("[broadcast] Sharing the screen without a microphone", error);
    return null;
  }
}

function captureScreen(quality: BroadcastQuality): Promise<MediaStream> {
  return navigator.mediaDevices.getDisplayMedia({
    video: { width: { max: quality.width }, height: { max: quality.height }, frameRate: { ideal: 30 } },
    audio: false,
  });
}

function sizeOf(track: MediaStreamTrack | undefined): Captured["size"] {
  const settings = track?.getSettings();
  if (!settings?.width || !settings.height) return null;
  return { width: settings.width, height: settings.height, frameRate: settings.frameRate ?? null };
}

/** Put the captured devices together into the one stream that is sent. */
function outgoing(source: BroadcastSource, devices: Devices): MediaStream {
  const { user, screen, composer } = devices;
  if (source === "camera" && user) return user;
  const video = composer ? [composer.track] : (screen?.getVideoTracks() ?? []);
  return new MediaStream([...video, ...(user?.getAudioTracks() ?? [])]);
}

function summarize(source: BroadcastSource, devices: Devices): Captured {
  const media = outgoing(source, devices);
  const camera = source === "screen" ? undefined : devices.user?.getVideoTracks()[0];
  return {
    media,
    source,
    camera: camera?.label ?? null,
    microphone: devices.user?.getAudioTracks()[0]?.label ?? null,
    screen: devices.screen?.getVideoTracks()[0]?.label ?? null,
    size: sizeOf(media.getVideoTracks()[0]),
  };
}

/** A message for the user from a capture or WHIP failure. */
export function broadcastErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return "The browser was not allowed to use the camera, microphone or screen. Allow it in the address bar, then choose again.";
    }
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
 * Capture a camera, a screen or both in the browser and publish it over WHIP.
 * `requestTarget` gets a fresh publish token each time the user goes live.
 * Everything is released when the component unmounts.
 */
export function useWhipBroadcast(requestTarget: () => Promise<WhipTarget>) {
  const [captured, setCaptured] = useState<Captured | null>(null);
  const [phase, setPhase] = useState<BroadcastPhase>("off");
  const [error, setError] = useState<string | null>(null);
  const [microphoneOn, setMicrophoneOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const devicesRef = useRef<Devices>(NO_DEVICES);
  const mediaRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<WhipSession | null>(null);
  /** Counts up when going live starts or is called off: an attempt that is no longer the last one ends itself. */
  const attemptRef = useRef(0);

  const fail = useCallback((cause: unknown) => {
    console.error("[broadcast] Failed", cause);
    setError(broadcastErrorMessage(cause));
    setPhase("failed");
  }, []);

  const endSession = useCallback(async () => {
    attemptRef.current += 1;
    const session = sessionRef.current;
    sessionRef.current = null;
    await session?.stop();
  }, []);

  const releaseAll = useCallback(() => {
    release(devicesRef.current, NO_DEVICES);
    devicesRef.current = NO_DEVICES;
    mediaRef.current = null;
  }, []);

  /** The browser's own "Stop sharing" button ends the share under the page's feet. */
  const watchScreen = useCallback(
    (screen: MediaStream) => {
      screen.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (devicesRef.current.screen !== screen) return;
        void endSession();
        releaseAll();
        setCaptured(null);
        setError("Screen sharing stopped.");
        setPhase("off");
      });
    },
    [endSession, releaseAll],
  );

  const capture = useCallback(
    async (source: BroadcastSource, settings: CaptureSettings) => {
      setError(null);
      const previous = devicesRef.current;
      const next: Devices = { ...NO_DEVICES };
      try {
        if (source !== "camera") {
          // Keep the screen already shared: asking again would reopen the browser's picker.
          next.screen = previous.screen ?? (await captureScreen(settings.quality));
          if (next.screen !== previous.screen) watchScreen(next.screen);
        }
        next.user =
          source === "screen"
            ? await captureMicrophone(settings.microphoneId)
            : await navigator.mediaDevices.getUserMedia({
                video: videoConstraints(settings),
                audio: audioConstraints(settings.microphoneId),
              });
        const screenTrack = next.screen?.getVideoTracks()[0];
        const cameraTrack = next.user?.getVideoTracks()[0];
        if (source === "both" && screenTrack && cameraTrack) {
          next.composer = composeScreenAndCamera(screenTrack, cameraTrack, settings.quality);
        }
        const result = summarize(source, next);
        release(previous, next);
        devicesRef.current = next;
        mediaRef.current = result.media;
        setCaptured(result);
        setMicrophoneOn(true);
        setCameraOn(true);
        // Still connecting with what was just released: that attempt must not go live behind a "ready" page.
        if (sessionRef.current === null) await endSession();
        setPhase(sessionRef.current === null ? "ready" : "live");
        // Replace what is being sent without reconnecting.
        await replaceSentTracks(sessionRef.current, result.media);
      } catch (error_) {
        // Drop what was just opened, keep what was already there.
        release(next, previous);
        fail(error_);
      }
    },
    [endSession, fail, watchScreen],
  );

  const goLive = useCallback(
    async (maxVideoBitrate: number) => {
      const stream = mediaRef.current;
      if (stream === null) return;
      setError(null);
      setPhase("connecting");
      attemptRef.current += 1;
      const attempt = attemptRef.current;
      const calledOff = () => attemptRef.current !== attempt;
      try {
        const target = await requestTarget();
        if (calledOff()) return;
        const session = await publishWhip(stream, { ...target, maxVideoBitrate });
        if (calledOff()) {
          await session.stop();
          return;
        }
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
        if (calledOff()) console.error("[broadcast] An attempt that was called off failed", error_);
        else fail(error_);
      }
    },
    [requestTarget, endSession, fail],
  );

  const stop = useCallback(async () => {
    await endSession();
    setPhase(mediaRef.current === null ? "off" : "ready");
  }, [endSession]);

  const toggleMicrophone = useCallback(() => {
    for (const track of devicesRef.current.user?.getAudioTracks() ?? []) track.enabled = !microphoneOn;
    setMicrophoneOn(!microphoneOn);
  }, [microphoneOn]);

  const toggleCamera = useCallback(() => {
    for (const track of devicesRef.current.user?.getVideoTracks() ?? []) track.enabled = !cameraOn;
    setCameraOn(!cameraOn);
  }, [cameraOn]);

  useEffect(
    () => () => {
      void endSession();
      releaseAll();
    },
    [endSession, releaseAll],
  );

  return { captured, phase, error, microphoneOn, cameraOn, capture, goLive, stop, toggleMicrophone, toggleCamera };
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
