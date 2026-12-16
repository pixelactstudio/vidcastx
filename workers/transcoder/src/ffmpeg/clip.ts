/**
 * A clip's own source (MKT-28): the range of the parent's source,
 * re-encoded so it starts exactly at `start` rather than at the keyframe
 * before it. High quality, since the clip is transcoded again from it.
 */
export function buildClipArgs(options: {
  inputPath: string;
  outputPath: string;
  start: number;
  end: number;
  hasVideo: boolean;
  hasAudio: boolean;
}): string[] {
  const { start, end } = options;
  return [
    "-ss",
    start.toFixed(3),
    "-i",
    options.inputPath,
    "-y",
    "-t",
    Math.max(0.1, end - start).toFixed(3),
    ...(options.hasVideo ? ["-map", "0:v:0", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16"] : ["-vn"]),
    // Every audio stream, so the clip keeps the parent's alternate tracks.
    ...(options.hasAudio ? ["-map", "0:a", "-c:a", "aac", "-b:a", "256k"] : ["-an"]),
    "-sn",
    "-dn",
    "-movflags",
    "+faststart",
    options.outputPath,
  ];
}
