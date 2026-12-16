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
