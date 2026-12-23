/**
 * Overall job progress (0-100) is split into bands so it only ever moves
 * forward: download 5, transcode 10-90, upload 90-99, done 100 (set by the
 * worker once the API has been notified).
 */
const TRANSCODE_START = 10;
const TRANSCODE_END = 90;
const UPLOAD_END = 99;

export function downloadProgress(): number {
  return 5;
}

/** Maps FFmpeg's own 0-100 progress into the transcode band. */
export function transcodeProgress(percent: number): number {
  return TRANSCODE_START + Math.floor((percent * (TRANSCODE_END - TRANSCODE_START)) / 100);
}

/** Maps uploaded/total files into the upload band. */
export function uploadProgress(uploaded: number, total: number): number {
  const fraction = total > 0 ? Math.min(uploaded / total, 1) : 1;
  return TRANSCODE_END + Math.floor(fraction * (UPLOAD_END - TRANSCODE_END));
}

/** What the job's progress holds: the overall percentage, and each H.264 rendition's own once they are planned. */
export interface JobProgress {
  percent: number;
  renditions?: Record<string, number>;
}

/** One FFmpeg run of a transcode and its share of the encoding work. */
export interface EncodePass {
  /** The renditions it encodes, all at the same pace. */
  names: string[];
  /** 0 to 1; the passes of a transcode add up to 1. */
  share: number;
}

/** The job's progress while pass `index` is `percent` done: the passes before it are finished, the ones after not begun. */
export function encodeProgress(passes: readonly EncodePass[], index: number, percent: number): JobProgress {
  const renditions: Record<string, number> = {};
  let encoded = 0;
  for (const [position, pass] of passes.entries()) {
    const done = position < index ? 100 : position === index ? percent : 0;
    encoded += pass.share * done;
    for (const name of pass.names) renditions[name] = done;
  }
  return { percent: transcodeProgress(encoded), renditions };
}
