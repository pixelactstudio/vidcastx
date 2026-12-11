import path from "node:path";

/**
 * HLS of sound alone: the single-rendition ladder of an audio-only source
 * (TX-30), and the alternate audio tracks of a source with several
 * (TX-30, MKT-09), each an AAC playlist of its own.
 */

/**
 * Every audio rendition: AAC stereo at 48 kHz, like the audio muxed into the
 * video renditions. `spec` is the output stream index part after the option's
 * own type (`":0"` gives `-c:a:0`), or empty for every audio stream.
 */
function aacArgs(spec: string, bitrateKbps: number): string[] {
  return [`-c:a${spec}`, "aac", `-b:a${spec}`, `${String(bitrateKbps)}k`, `-ac${spec}`, "2", `-ar${spec}`, "48000"];
}

/** HLS muxer options shared by the audio playlists; `keyInfoPath` encrypts the segments (AES-128). */
function hlsArgs(segmentSeconds: number, keyInfoPath: string | undefined): string[] {
  return [
    "-f",
    "hls",
    "-hls_time",
    String(segmentSeconds),
    "-hls_playlist_type",
    "vod",
    ...(keyInfoPath === undefined ? [] : ["-hls_key_info_file", keyInfoPath]),
  ];
}

export interface AudioLadderOptions {
  inputPath: string;
  outputDir: string;
  bitrateKbps: number;
  segmentSeconds: number;
  audioFilter?: string;
  keyInfoPath?: string;
}

/** The rendition name of an audio-only source's ladder. */
export const AUDIO_ONLY_RENDITION = "audio";

/**
 * The ladder of an audio-only source: one AAC rendition
 * (`audio_playlist.m3u8`) and a master playlist FFmpeg writes, so playback
 * works the same as for a video.
 */
export function buildAudioLadderArgs(options: AudioLadderOptions): string[] {
  const { inputPath, outputDir } = options;
  return [
    "-i",
    inputPath,
    "-y",
    "-vn",
    "-sn",
    "-dn",
    "-map",
    "0:a:0",
    ...aacArgs(":0", options.bitrateKbps),
    ...(options.audioFilter === undefined ? [] : ["-filter:a:0", options.audioFilter]),
    ...hlsArgs(options.segmentSeconds, options.keyInfoPath),
    "-hls_segment_filename",
    path.join(outputDir, "%v_segment%03d.ts"),
    "-master_pl_name",
    "master.m3u8",
    "-var_stream_map",
    `a:0,name:${AUDIO_ONLY_RENDITION}`,
    path.join(outputDir, "%v_playlist.m3u8"),
  ];
}

/** The playlist name of the source's audio stream `index` (`audio2_playlist.m3u8`). */
export function sourceAudioPlaylistName(index: number): string {
  return `audio${String(index)}_playlist.m3u8`;
}

export interface AudioTracksOptions {
  inputPath: string;
  outputDir: string;
  /** Audio stream indexes (`0:a:<index>`) to package, each its own playlist. */
  indexes: readonly number[];
  bitrateKbps: number;
  segmentSeconds: number;
  keyInfoPath?: string;
}

/**
 * One FFmpeg run that packages each listed audio stream as its own HLS
 * playlist: one output per stream, so a failure is all or nothing.
 */
export function buildAudioTracksArgs(options: AudioTracksOptions): string[] {
  const { inputPath, outputDir, indexes } = options;
  return [
    "-i",
    inputPath,
    "-y",
    ...indexes.flatMap((index) => [
      "-map",
      `0:a:${String(index)}`,
      "-vn",
      "-sn",
      "-dn",
      ...aacArgs("", options.bitrateKbps),
      ...hlsArgs(options.segmentSeconds, options.keyInfoPath),
      "-hls_segment_filename",
      path.join(outputDir, `audio${String(index)}_segment%03d.ts`),
      path.join(outputDir, sourceAudioPlaylistName(index)),
    ]),
  ];
}

/**
 * One uploaded alternate audio file as an HLS playlist (MKT-09): its first
 * audio stream, AAC, segments next to the playlist.
 */
export function buildUploadedTrackArgs(
  inputPath: string,
  outputDir: string,
  bitrateKbps: number,
  segmentSeconds: number,
): string[] {
  return [
    "-i",
    inputPath,
    "-y",
    "-map",
    "0:a:0",
    "-vn",
    "-sn",
    "-dn",
    ...aacArgs("", bitrateKbps),
    ...hlsArgs(segmentSeconds, undefined),
    "-hls_segment_filename",
    path.join(outputDir, "segment%03d.ts"),
    path.join(outputDir, "playlist.m3u8"),
  ];
}
