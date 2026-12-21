/** The screen with the camera in a corner, drawn on a canvas: one video track to send. */
export interface Composer {
  track: MediaStreamTrack;
  stop: () => void;
}

const FRAME_RATE = 30;
/** The camera's width as a share of the picture, and its distance from the corner. */
const CAMERA_SHARE = 0.24;
const MARGIN_SHARE = 0.02;

/**
 * Frames are timed by a worker: a hidden tab (the usual case while sharing a screen) throttles the
 * page's own timers and stops `requestAnimationFrame`.
 */
function startTicker(tick: () => void): () => void {
  const source = `setInterval(() => postMessage(0), ${String(1000 / FRAME_RATE)});`;
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  const worker = new Worker(url);
  worker.addEventListener("message", tick);
  return () => {
    worker.terminate();
    URL.revokeObjectURL(url);
  };
}

function hiddenVideo(track: MediaStreamTrack): HTMLVideoElement {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([track]);
  video.play().catch((error: unknown) => {
    console.error("[broadcast] Could not play a source to combine it", error);
  });
  return video;
}

/** Draw `video` as large as it fits in the box, keeping its shape. */
function drawContained(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  box: { x: number; y: number; width: number; height: number },
): void {
  if (video.videoWidth === 0 || video.videoHeight === 0) return;
  const scale = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  context.drawImage(video, box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height);
}

export function composeScreenAndCamera(
  screen: MediaStreamTrack,
  camera: MediaStreamTrack,
  size: { width: number; height: number },
): Composer {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  const [track] = context ? canvas.captureStream(FRAME_RATE).getVideoTracks() : [];
  if (!context || !track) throw new Error("This browser cannot combine the screen and the camera.");

  const screenVideo = hiddenVideo(screen);
  const cameraVideo = hiddenVideo(camera);
  const inset = {
    width: size.width * CAMERA_SHARE,
    height: size.height * CAMERA_SHARE,
    x: size.width * (1 - CAMERA_SHARE - MARGIN_SHARE),
    y: size.height * (1 - CAMERA_SHARE - MARGIN_SHARE),
  };
  const stopTicker = startTicker(() => {
    context.fillStyle = "black";
    context.fillRect(0, 0, size.width, size.height);
    drawContained(context, screenVideo, { x: 0, y: 0, ...size });
    if (camera.enabled) drawContained(context, cameraVideo, inset);
  });

  return {
    track,
    stop() {
      stopTicker();
      track.stop();
      screenVideo.srcObject = null;
      cameraVideo.srcObject = null;
    },
  };
}
