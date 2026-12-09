import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Job } from "@vidcastx/queue";
import type { LiveJobData } from "@vidcastx/queue/types";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";
import type { Redis } from "ioredis";

import { liveJobId } from "@vidcastx/queue/types";
import { probeVideo } from "@vidcastx/worker-kit/ffmpeg/probe";
import { startHeartbeat } from "@vidcastx/worker-kit/heartbeat";

import type { LiveApi } from "./api";
import type { ChunkReport } from "./captions/live-captions";
import type { Transcriber } from "./captions/stt";
import type { LiveSource } from "./ffmpeg/live-args";
import type { SpawnFfmpeg } from "./ffmpeg/process";
import type { LiveFiles } from "./live-files";
import type { RestartPolicy } from "./restart-policy";
import type { EndAnnouncements } from "./session-end";
import { LiveCaptions } from "./captions/live-captions";
import {
  buildPassthroughLiveArgs,
  buildStandardLiveArgs,
  liveVariants,
  liveWindowSegments,
  MASTER_PLAYLIST,
  PASSTHROUGH_RENDITION,
  passthroughMaster,
  redactSecret,
  RTSP_INPUT_OPTIONS,
  STANDARD_ANALYSIS_OPTIONS,
} from "./ffmpeg/live-args";
import { startFfmpeg } from "./ffmpeg/process";
import { claimStream, OWNER_REFRESH_MS, OWNER_TTL_SECONDS, releaseStream } from "./ownership";
import { outputIsPlayable } from "./readiness";
import { DEFAULT_RESTART_POLICY, failuresAfterRun, restartDelayMs } from "./restart-policy";
import { pruneSegments } from "./segment-pruner";
import { SessionEnd } from "./session-end";
import { SIMULCAST_RETRY_POLICY } from "./simulcast/retry-policy";
import { SessionSimulcast } from "./simulcast/simulcast";

export interface LiveWorkerDeps {
  api: LiveApi;
  /** For the owner registration and the `live:ended` key. */
  redis: Redis;
  announcements: EndAnnouncements;
  files: LiveFiles;
  /** Sessions write their HLS under `<outputRoot>/<stream id>/<session id>/`. */
  outputRoot: string;
  /** This worker's internal base URL, registered as the owner of the streams it runs. */
  baseUrl: string;
  /** `rtsp://…` of a session's stream on its MediaMTX (`data.ingest`), with the read credentials. */
  inputUrl: (session: LiveJobData) => string;
  /** Scrubbed from everything the worker logs or reports. */
  readSecret: string;
  /** FFmpeg video encoder for standard mode. */
  encoder: string;
  /** Reads the live input's height, frame rate and audio (standard mode). */
  probe?: (inputUrl: string) => Promise<LiveSource>;
  spawn?: SpawnFfmpeg;
  restartPolicy?: RestartPolicy;
  /** How long an ended session's output is still served (and its owner kept) before it is deleted. */
  lingerMs?: number;
  ownerTtlSeconds?: number;
  ownerRefreshMs?: number;
  /** How often the output folder is checked for the first segments. */
  readinessPollMs?: number;
  /** After ingest says the session ended, how long FFmpeg may keep reading before it is asked to stop. */
  endGraceMs?: number;
  /** Speech-to-text for live captions; without it, sessions that ask for captions run without them. */
  transcribe?: Transcriber;
  /** How often live captions look for new segments. */
  captionsPollMs?: number;
  /** Called after every caption chunk (tests measure the delay with it). */
  onCaptionChunk?: (report: ChunkReport) => void;
  /** How often segments that left the playlists' window are swept from the disk. */
  pruneIntervalMs?: number;
  /** Simulcast tuning (tests): the retry policy, how often targets are refreshed, and FFmpeg's spawn. */
  simulcast?: { policy?: RestartPolicy; refreshMs?: number; spawn?: SpawnFfmpeg };
}

export type LiveJobResult =
  | { outcome: "ended"; restarts: number }
  | { outcome: "errored"; restarts: number; reason: string };

const DEFAULT_LINGER_MS = 30_000;
const DEFAULT_READINESS_POLL_MS = 500;
const DEFAULT_END_GRACE_MS = 5000;
/** Five segments: FFmpeg deletes as it goes, so the sweep only catches what it left behind. */
const DEFAULT_PRUNE_INTERVAL_MS = 10_000;

function defaultProbe(inputUrl: string): Promise<LiveSource> {
  return probeVideo(inputUrl, [...RTSP_INPUT_OPTIONS, ...STANDARD_ANALYSIS_OPTIONS]);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What one session needs to run FFmpeg: its arguments and the renditions it will write. */
interface Output {
  args: string[];
  renditions: string[];
  /** The rendition live captions read the audio from; null when the input has no audio. */
  captionsRendition: string | null;
}

/** The smallest rendition: every rendition carries the same audio, and its segments are the cheapest to read. */
function smallestRendition(variants: readonly StreamVariant[]): string | null {
  return variants.toSorted((a, b) => a.height - b.height)[0]?.name ?? null;
}

/** One live session on this worker: the state the parts below share. */
class LiveSession {
  playable = false;
  private output: Output | undefined;
  private activeReported = false;
  private captions: LiveCaptions | undefined;
  /** Scrubs the read secret from FFmpeg's output. */
  readonly redact: (text: string) => string;
  readonly data: LiveJobData;
  readonly deps: LiveWorkerDeps;
  readonly directory: string;
  readonly end: SessionEnd;

  constructor(data: LiveJobData, deps: LiveWorkerDeps, directory: string, end: SessionEnd) {
    this.data = data;
    this.deps = deps;
    this.directory = directory;
    this.end = end;
    const secret = deps.readSecret;
    this.redact = (text) => redactSecret(redactSecret(text, secret), encodeURIComponent(secret));
  }

  /** This connection of the session (its job ID): what the stream's folder and files belong to. */
  get connectionId(): string {
    return liveJobId(this.data.sessionId, this.data.connection);
  }

  get tag(): string {
    return `[live ${this.data.streamId}/${this.connectionId}]`;
  }

  /** The FFmpeg arguments, worked out once: standard mode probes the input first (it can fail; the next attempt retries). */
  private async prepareOutput(): Promise<Output> {
    if (this.output) return this.output;
    const options = {
      inputUrl: this.deps.inputUrl(this.data),
      outputDir: this.directory,
      sessionId: this.data.sessionId,
      arrivalTimestamps: this.data.protocol === "webrtc",
      encoder: this.deps.encoder,
      // The DVR window, or the plain 12 s one: how far back viewers can seek.
      playlistSegments: liveWindowSegments(this.data.dvrWindowSeconds),
    };
    if (this.data.mode === "passthrough") {
      await writeFile(path.join(this.directory, MASTER_PLAYLIST), passthroughMaster());
      // The encoder's audio is copied as it is; a silent stream's chunks fail and get empty captions.
      this.output = {
        args: buildPassthroughLiveArgs(options),
        renditions: [PASSTHROUGH_RENDITION],
        captionsRendition: PASSTHROUGH_RENDITION,
      };
    } else {
      const source = await (this.deps.probe ?? defaultProbe)(options.inputUrl);
      const variants = liveVariants(source);
      console.log(
        "%s %sp input, renditions %s",
        this.tag,
        String(source.height),
        variants.map((v) => v.name).join(", "),
      );
      this.output = {
        args: buildStandardLiveArgs(options, variants, source.hasAudio),
        renditions: variants.map((variant) => variant.name),
        captionsRendition: source.hasAudio ? smallestRendition(variants) : null,
      };
    }
    return this.output;
  }

  /**
   * Start live captions once, when the session asked for them, speech-to-text
   * is configured and the input has audio. They outlive FFmpeg restarts.
   */
  async startCaptions(output: Output): Promise<void> {
    const language = this.data.captions?.language;
    if (this.captions || language === undefined) return;
    if (!this.deps.transcribe) {
      console.warn("%s live captions are on, but this worker has no AI_STT_BASE_URL or AI_STT_API_KEY", this.tag);
      return;
    }
    if (output.captionsRendition === null) {
      console.warn("%s live captions are on, but the input has no audio", this.tag);
      return;
    }
    this.captions = new LiveCaptions({
      directory: this.directory,
      sessionId: this.data.sessionId,
      rendition: output.captionsRendition,
      language,
      windowSegments: liveWindowSegments(this.data.dvrWindowSeconds),
      transcribe: this.deps.transcribe,
      pollMs: this.deps.captionsPollMs,
      onChunk: (report) => {
        this.logCaptionChunk(report);
        this.deps.onCaptionChunk?.(report);
      },
    });
    await this.captions.start();
    console.log("%s live captions (%s) from %s", this.tag, language, output.captionsRendition);
  }

  private logCaptionChunk(report: ChunkReport): void {
    if (report.error !== null) return;
    const behind = report.audioEndAt === null ? "?" : String(report.publishedAt - report.audioEndAt);
    console.log(
      "%s captions for segments %s–%s: %s ms after the audio (cut %s ms, speech-to-text %s ms)",
      this.tag,
      String(report.firstSequence),
      String(report.lastSequence),
      behind,
      String(report.extractMs),
      String(report.transcribeMs),
    );
  }

  async stopCaptions(): Promise<void> {
    await this.captions?.stop();
  }

  /** Check the folder once; the first time it is playable, tell the API the stream is active. */
  async checkReadiness(): Promise<void> {
    if (!this.output || this.activeReported) return;
    if (!this.playable) this.playable = await outputIsPlayable(this.directory, this.output.renditions);
    if (!this.playable) return;
    const result = await this.deps.api.markActive(this.data.sessionId);
    this.activeReported = true;
    if (result === "conflict") console.warn("%s the API would not mark the stream active; it has moved on", this.tag);
    else console.log("%s active", this.tag);
  }

  /** Delete the segments that left the window and that FFmpeg did not (nothing before FFmpeg's first run). */
  async prune(): Promise<void> {
    if (!this.output) return;
    const deleted = await pruneSegments(this.directory, this.data.sessionId, this.output.renditions);
    if (deleted > 0) console.log("%s removed %d segments behind the window", this.tag, deleted);
  }

  /** Run FFmpeg once, until it exits. */
  async runOnce(): Promise<{ ranMs: number; reason: string }> {
    let output: Output;
    try {
      output = await this.prepareOutput();
    } catch (error) {
      console.error("%s could not read the input", this.tag, error);
      return { ranMs: 0, reason: `Could not read the input: ${this.redact(errorMessage(error))}` };
    }
    try {
      await this.startCaptions(output);
    } catch (error) {
      // The video goes on without captions; the next FFmpeg start tries again.
      console.error("%s could not start live captions", this.tag, error);
    }
    const ffmpeg = startFfmpeg(output.args, { spawn: this.deps.spawn, redact: this.redact });
    const cancel = this.end.onAnnounced(() => {
      ffmpeg.stop(this.deps.endGraceMs ?? DEFAULT_END_GRACE_MS);
    });
    const exit = await ffmpeg.exited;
    cancel();
    return { ranMs: exit.ranMs, reason: exit.reason };
  }

  /** Wait `ms`, or less if the end is announced meanwhile. */
  async pause(ms: number): Promise<void> {
    if (this.end.wasAnnounced) return;
    await new Promise<void>((resolve) => {
      const finish = (): void => {
        clearTimeout(timer);
        stopListening();
        resolve();
      };
      const timer = setTimeout(finish, ms);
      // Not announced yet (checked above), so this does not call `finish` before it is assigned.
      const stopListening = this.end.onAnnounced(finish);
    });
  }
}

/**
 * Run FFmpeg until the session ends, restarting it after a crash with
 * backoff. A run that exits once the session is over is the clean end;
 * `maxFailures` exits in a row without it report the session as errored.
 */
async function supervise(session: LiveSession): Promise<LiveJobResult> {
  const policy = session.deps.restartPolicy ?? DEFAULT_RESTART_POLICY;
  let failures = 0;
  let restarts = 0;
  for (;;) {
    const run = await session.runOnce();
    if (await session.end.hasEnded(session.playable)) return { outcome: "ended", restarts };

    failures = failuresAfterRun(failures, run.ranMs, policy);
    console.warn("%s %s (failure %s of %s)", session.tag, run.reason, String(failures), String(policy.maxFailures));
    if (failures >= policy.maxFailures) {
      return { outcome: "errored", restarts, reason: `${String(failures)} failures in a row; last: ${run.reason}` };
    }
    await session.pause(restartDelayMs(failures, policy));
    if (session.end.wasAnnounced) return { outcome: "ended", restarts };
    restarts++;
  }
}

/** Poll the output folder until the stream is active, logging (and retrying after) failures. */
function watchReadiness(session: LiveSession): () => void {
  const pollMs = session.deps.readinessPollMs ?? DEFAULT_READINESS_POLL_MS;
  let checking = false;
  const timer = setInterval(() => {
    if (checking) return;
    checking = true;
    session
      .checkReadiness()
      .catch((error: unknown) => {
        console.error("%s could not report the stream active; retrying", session.tag, error);
      })
      .finally(() => {
        checking = false;
      });
  }, pollMs);
  return () => {
    clearInterval(timer);
  };
}

/** Sweep the session folder now and then, so the disk holds the window and little more, whatever FFmpeg does. */
function watchDisk(session: LiveSession): () => void {
  let pruning = false;
  const timer = setInterval(() => {
    if (pruning) return;
    pruning = true;
    session
      .prune()
      .catch((error: unknown) => {
        console.error("%s could not remove old segments; retrying", session.tag, error);
      })
      .finally(() => {
        pruning = false;
      });
  }, session.deps.pruneIntervalMs ?? DEFAULT_PRUNE_INTERVAL_MS);
  return () => {
    clearInterval(timer);
  };
}

/** After the linger, stop serving the session, drop the owner registration and delete the files. */
function scheduleCleanup(session: LiveSession): void {
  const { deps, data, directory } = session;
  const timer = setTimeout(() => {
    void (async () => {
      try {
        // A reconnect within the window may already serve the stream from the session's next connection.
        if (deps.files.sessionOf(data.streamId) === session.connectionId) {
          deps.files.withdraw(data.streamId, session.connectionId);
          await releaseStream(deps.redis, data.streamId, deps.baseUrl);
        }
        await rm(directory, { recursive: true, force: true });
      } catch (error) {
        console.error("%s could not clean up after the session", session.tag, error);
      }
    })();
  }, deps.lingerMs ?? DEFAULT_LINGER_MS);
  timer.unref();
}

/** Forward the session to its simulcast targets, each by its own FFmpeg, alongside the HLS output. */
function startSimulcast(session: LiveSession): SessionSimulcast {
  const { deps, data } = session;
  const simulcast = new SessionSimulcast({
    api: deps.api,
    sessionId: data.sessionId,
    inputUrl: deps.inputUrl(data),
    redact: session.redact,
    policy: deps.simulcast?.policy ?? SIMULCAST_RETRY_POLICY,
    refreshMs: deps.simulcast?.refreshMs,
    spawn: deps.simulcast?.spawn,
    tag: session.tag,
  });
  simulcast.start();
  return simulcast;
}

/**
 * One live session, start to end: claim the stream in Redis (refreshed by a
 * heartbeat), serve its folder, run FFmpeg until ingest says the session is
 * over, report `active` once the first segments exist and `errored` if FFmpeg
 * cannot be kept running, and forward the input to the stream's simulcast
 * targets meanwhile. The output stays up for a short linger afterwards.
 */
export async function runLiveSession(data: LiveJobData, deps: LiveWorkerDeps): Promise<LiveJobResult> {
  // One folder per connection: the previous connection's cleanup never touches a reconnect's output.
  const connectionId = liveJobId(data.sessionId, data.connection);
  const directory = path.join(deps.outputRoot, data.streamId, connectionId);
  await mkdir(directory, { recursive: true });
  const end = await SessionEnd.watch(deps.redis, deps.announcements, data.sessionId);
  const session = new LiveSession(data, deps, directory, end);
  const ownerTtl = deps.ownerTtlSeconds ?? OWNER_TTL_SECONDS;

  deps.files.publish(data.streamId, connectionId, directory);
  await claimStream(deps.redis, data.streamId, deps.baseUrl, ownerTtl);
  const stopHeartbeat = startHeartbeat(
    () => claimStream(deps.redis, data.streamId, deps.baseUrl, ownerTtl),
    deps.ownerRefreshMs ?? OWNER_REFRESH_MS,
  );
  const stopReadiness = watchReadiness(session);
  const stopPruning = watchDisk(session);
  const simulcast = startSimulcast(session);
  // Once ingest says the session is over, a target's dropped input is the end, not a failure to retry.
  const cancelSimulcastStop = end.onAnnounced(() => {
    void simulcast.stop();
  });
  console.log("%s started (%s, DVR window %d s)", session.tag, data.mode, data.dvrWindowSeconds ?? 0);

  try {
    const result = await supervise(session);
    if (result.outcome === "errored") {
      console.error("%s giving up: %s", session.tag, result.reason);
      await deps.api.markErrored(data.sessionId, result.reason);
    } else {
      console.log("%s ended after %s restarts", session.tag, String(result.restarts));
    }
    return result;
  } finally {
    stopReadiness();
    stopPruning();
    cancelSimulcastStop();
    await Promise.all([simulcast.stop(), session.stopCaptions()]);
    await stopHeartbeat();
    end.close();
    scheduleCleanup(session);
  }
}

/** The BullMQ processor of the `live` queue. */
export function createLiveProcessor(deps: LiveWorkerDeps): (job: Job<LiveJobData>) => Promise<LiveJobResult> {
  return (job) => runLiveSession(job.data, deps);
}
