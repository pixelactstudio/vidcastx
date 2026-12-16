import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ExtractAudio } from "./audio";
import type { MediaSegment } from "./media-playlist";
import type { Transcriber } from "./stt";
import type { SubtitleSegment } from "./webvtt";
import { extractChunkAudio } from "./audio";
import { nextChunk, parseMediaPlaylist } from "./media-playlist";
import { buildSubtitlePlaylist, buildVttSegment } from "./webvtt";

/** The live subtitles media playlist every captioned session writes next to its video. */
export const CAPTIONS_PLAYLIST = "captions.m3u8";
/**
 * Video segments per caption chunk: 3 × 2 s = 6 s of audio per request. Long
 * enough for speech-to-text to see whole phrases, short enough that captions
 * trail the picture by seconds (the PR of L12 has the measurements).
 */
export const CHUNK_SEGMENTS = 3;
/** Caption segments the subtitles playlist lists at least: 4 × 6 s covers the video's 12 s window with room. */
const MIN_PLAYLIST_CHUNKS = 4;
/** Caption files kept on disk after they leave the playlist, for viewers that read it just before. */
const KEEP_CHUNKS_AFTER = 2;
const DEFAULT_POLL_MS = 500;
/** The scratch file the audio of a chunk is cut into (never served: the file server only serves m3u8, ts and vtt). */
const WAV_FILE = "captions-chunk.wav";

/** How one chunk went, for logs and the delay measurement. */
export interface ChunkReport {
  /** Media sequence of the chunk's first and last video segments. */
  firstSequence: number;
  lastSequence: number;
  audioSeconds: number;
  cues: number;
  /** When the captions were published (ms since the epoch). */
  publishedAt: number;
  /** When the last audio of the chunk was muxed, from the playlist's program date time; null without one. */
  audioEndAt: number | null;
  extractMs: number;
  transcribeMs: number;
  /** Why the chunk has no captions, if it failed. */
  error: string | null;
}

export interface LiveCaptionsOptions {
  /** The session's output folder. */
  directory: string;
  sessionId: string;
  /** The video rendition whose playlist and segments the audio is read from. */
  rendition: string;
  /** ISO 639-1 code of the spoken language. */
  language: string;
  /**
   * Segments the video playlists list (the DVR window, or the short default
   * one): the subtitles playlist covers as much, so viewers who seek back keep
   * their captions.
   */
  windowSegments?: number;
  transcribe: Transcriber;
  extract?: ExtractAudio;
  pollMs?: number;
  /** Called after every chunk. */
  onChunk?: (report: ChunkReport) => void;
  now?: () => number;
}

/** A chunk's WebVTT segment and how it went. */
interface ChunkOutcome {
  vtt: string;
  cues: number;
  extractMs: number;
  transcribeMs: number;
  error: string | null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

/** Caption segments the subtitles playlist lists for a video window of `windowSegments` segments. */
export function playlistChunks(windowSegments = 0): number {
  return Math.max(MIN_PLAYLIST_CHUNKS, Math.ceil(windowSegments / CHUNK_SEGMENTS) + 1);
}

function captionFileName(sessionId: string, firstSequence: number): string {
  return `${sessionId}_captions_${String(firstSequence).padStart(5, "0")}.vtt`;
}

/**
 * Live captions for one session. It follows one rendition's media playlist,
 * and every `CHUNK_SEGMENTS` new segments it cuts their audio, sends it to
 * speech-to-text and publishes a WebVTT segment in `captions.m3u8`. Chunks run
 * one at a time; one that fails gets an empty caption segment so the playlist
 * stays continuous, and a provider slower than the stream skips the segments
 * that left the video playlist meanwhile.
 */
export class LiveCaptions {
  private readonly options: LiveCaptionsOptions;
  private readonly windowChunks: number;
  private readonly published: SubtitleSegment[] = [];
  private nextSequence: number | null = null;
  private subtitleSequence = 0;
  private previousText = "";
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | null = null;
  private stopped = false;

  constructor(options: LiveCaptionsOptions) {
    this.options = options;
    this.windowChunks = playlistChunks(options.windowSegments);
  }

  private get now(): number {
    return (this.options.now ?? Date.now)();
  }

  private get tag(): string {
    return `[live captions ${this.options.sessionId}]`;
  }

  /** Publish the empty playlist (so the subtitles track is offered from the start) and follow the video. */
  async start(): Promise<void> {
    await this.writePlaylist();
    this.timer = setInterval(() => {
      void this.tick();
    }, this.options.pollMs ?? DEFAULT_POLL_MS);
  }

  /** Stop following the video, after the chunk in progress. */
  async stop(): Promise<void> {
    this.stopped = true;
    clearInterval(this.timer);
    await this.running;
  }

  /** One poll: caption every complete chunk there is. Exposed for tests. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = this.drain()
      .catch((error: unknown) => {
        console.error("%s could not follow the video playlist; retrying", this.tag, error);
      })
      .finally(() => {
        this.running = null;
      });
    await this.running;
  }

  private async drain(): Promise<void> {
    const { directory, rendition } = this.options;
    const text = await readIfPresent(path.join(directory, `${rendition}.m3u8`));
    if (text === null) return;
    const playlist = parseMediaPlaylist(text);
    const last = playlist.segments.at(-1);
    if (!last) return;
    // Start with the newest chunk, not a backlog: a restarted captioner catches up at the live edge.
    this.nextSequence ??= Math.max(playlist.mediaSequence, last.sequence - CHUNK_SEGMENTS + 1);

    for (;;) {
      if (this.stopped) return;
      const chunk = nextChunk(playlist, this.nextSequence, CHUNK_SEGMENTS);
      if (!chunk) return;
      await this.caption(chunk);
      this.nextSequence = (chunk.at(-1)?.sequence ?? this.nextSequence) + 1;
    }
  }

  private async transcribeChunk(chunk: MediaSegment[], duration: number): Promise<Omit<ChunkOutcome, "error">> {
    const { directory, language } = this.options;
    const extract = this.options.extract ?? extractChunkAudio;
    const startedAt = this.now;
    const { audio, startPts } = await extract(
      chunk.map((segment) => path.join(directory, segment.uri)),
      path.join(directory, WAV_FILE),
    );
    const extractedAt = this.now;
    const result = await this.options.transcribe({ audio, language, previousText: this.previousText, duration });
    this.previousText = result.text;
    return {
      vtt: buildVttSegment(result.cues, startPts, duration),
      cues: result.cues.length,
      extractMs: extractedAt - startedAt,
      transcribeMs: this.now - extractedAt,
    };
  }

  private async caption(chunk: MediaSegment[]): Promise<void> {
    const [first] = chunk;
    const last = chunk.at(-1);
    if (!first || !last) return;
    let duration = 0;
    for (const segment of chunk) duration += segment.duration;

    let outcome: ChunkOutcome;
    try {
      outcome = { ...(await this.transcribeChunk(chunk, duration)), error: null };
    } catch (error) {
      console.error(
        "%s no captions for segments %s–%s",
        this.tag,
        String(first.sequence),
        String(last.sequence),
        error,
      );
      this.previousText = "";
      // An empty caption segment keeps the playlist continuous.
      outcome = {
        vtt: buildVttSegment([], null, duration),
        cues: 0,
        extractMs: 0,
        transcribeMs: 0,
        error: errorMessage(error),
      };
    }

    const uri = captionFileName(this.options.sessionId, first.sequence);
    const { vtt, ...measured } = outcome;
    await writeFile(path.join(this.options.directory, uri), vtt);
    this.published.push({
      sequence: this.subtitleSequence++,
      duration,
      uri,
      programDateTime: first.programDateTime,
      discontinuity: first.discontinuity,
    });
    await this.writePlaylist();
    await this.prune();

    const report: ChunkReport = {
      firstSequence: first.sequence,
      lastSequence: last.sequence,
      audioSeconds: duration,
      publishedAt: this.now,
      audioEndAt: last.programDateTime === null ? null : last.programDateTime + last.duration * 1000,
      ...measured,
    };
    this.options.onChunk?.(report);
  }

  private async writePlaylist(): Promise<void> {
    const window = this.published.slice(-this.windowChunks);
    const target = Math.max(CHUNK_SEGMENTS * 2, ...window.map((segment) => segment.duration));
    const file = path.join(this.options.directory, CAPTIONS_PLAYLIST);
    // Written aside and renamed in one step, so the file server never serves half a playlist.
    const temporary = `${file}.tmp`;
    await writeFile(temporary, buildSubtitlePlaylist(window, target));
    await rename(temporary, file);
  }

  /** Delete caption files that left the playlist a while ago. */
  private async prune(): Promise<void> {
    const keep = this.windowChunks + KEEP_CHUNKS_AFTER;
    const old = this.published.splice(0, Math.max(0, this.published.length - keep));
    await Promise.all(old.map((segment) => rm(path.join(this.options.directory, segment.uri), { force: true })));
  }
}
