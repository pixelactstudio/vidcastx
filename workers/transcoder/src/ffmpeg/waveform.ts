/** The poster of an audio-only video: its waveform, 1280 × 720, light on dark. */
const WAVEFORM_SIZE = "1280x720";

/** FFmpeg arguments that draw the whole first audio stream as one waveform picture (JPEG). */
export function buildWaveformArgs(inputPath: string, outputPath: string): string[] {
  return [
    "-i",
    inputPath,
    "-y",
    "-filter_complex",
    [
      `color=c=0x111827:s=${WAVEFORM_SIZE}[bg]`,
      `[0:a:0]aformat=channel_layouts=mono,showwavespic=s=${WAVEFORM_SIZE}:colors=0x60a5fa[wave]`,
      "[bg][wave]overlay=shortest=1:format=auto,format=yuvj420p[out]",
    ].join(";"),
    "-map",
    "[out]",
    "-frames:v",
    "1",
    "-q:v",
    "3",
    outputPath,
  ];
}
