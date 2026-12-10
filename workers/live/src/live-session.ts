import { randomUUID } from "node:crypto";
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
import type { ArchivedPath } from "./low-latency-archive";
import type { StreamClaim } from "./ownership";
import type { MediaMtxHls } from "./readiness";
import type { RestartPolicy } from "./restart-policy";
import type { EndAnnouncements } from "./session-end";
import { LiveCaptions } from "./captions/live-captions";
import {
  buildLowLatencyLiveArgs,
  buildPassthroughLiveArgs,
  buildStandardLiveArgs,
  liveVariants,
  lowLatencyMaster,
  liveWindowSegments,
  MASTER_PLAYLIST,
  PASSTHROUGH_RENDITION,
  passthroughMaster,
  redactSecret,
  RTSP_INPUT_OPTIONS,
  STANDARD_ANALYSIS_OPTIONS,
} from "./ffmpeg/live-args";
import { startFfmpeg } from "./ffmpeg/process";
import { LowLatencyArchive } from "./low-latency-archive";
import { claimStream, OWNER_REFRESH_MS, OWNER_TTL_SECONDS, refreshClaim, releaseStream } from "./ownership";
import { mediaMtxIsPlayable, outputIsPlayable } from "./readiness";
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
  /** x264 preset of standard mode (`LIVE_PRESET`). */
  preset?: string;
  /** The tallest rendition standard mode encodes (`LIVE_MAX_HEIGHT`); unset: the input's height. */
  maxHeight?: number | undefined;
  /**
   * Low-Latency HLS (L9): where a rendition is published back into MediaMTX
   * (`rtsp://…/live/<id>/<rendition>`, with the worker's credentials), and MediaMTX's HLS server.
   * Without it, `low` sessions run like `standard` ones.
   */
  lowLatency?: {
    publishUrl: (session: LiveJobData, rendition: string) => string;
    /** MediaMTX's HLS server on the session's ingest server. */
    hls: (session: LiveJobData) => MediaMtxHls;
    /** Reads MediaMTX's HLS (tests). */
    fetchImpl?: typeof fetch;
  };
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
  /** How often a low-latency session with a DVR window copies MediaMTX's new segments (it keeps a few seconds). */
  archiveIntervalMs?: number;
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
/** MediaMTX keeps 7 segments of at least 1 s (a keyframe interval): a copy each second never misses one. */
const DEFAULT_ARCHIVE_INTERVAL_MS = 1000;

function defaultProbe(inputUrl: string): Promise<LiveSource> {
  return probeVideo(inputUrl, [...RTSP_INPUT_OPTIONS, ...STANDARD_ANALYSIS_OPTIONS]);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What one session needs to run FFmpeg: its arguments, and how to tell viewers can watch. */
interface Output {
  args: string[];
  isPlayable: () => Promise<boolean>;
  /** The renditions FFmpeg writes to the folder, whose old segments the pruner sweeps. */
  renditions: string[];
  /** Low latency with a DVR window: the copy of MediaMTX's segments that the window needs. */
  archive?: LowLatencyArchive;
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
      preset: this.deps.preset,
      // The DVR window, or the plain 12 s one: how far back viewers can seek.
      playlistSegments: liveWindowSegments(this.data.dvrWindowSeconds),
    };
    const lowLatency = this.lowLatency();
    if (this.data.mode === "passthrough") {
      await writeFile(path.join(this.directory, MASTER_PLAYLIST), passthroughMaster());
      const onDisk = () => outputIsPlayable(this.directory, [PASSTHROUGH_RENDITION]);
      // Low latency (option B): MediaMTX packages the encoder's own stream; the worker's copy stays
      // (recording and standard playback read it), and the stream is active once both play.
      const ingestPath = `live/${this.data.streamId}`;
      const isPlayable = lowLatency
        ? async () => (await onDisk()) && (await mediaMtxIsPlayable(lowLatency.hls, [ingestPath]))
        : onDisk;
      this.output = {
        args: buildPassthroughLiveArgs(options),
        isPlayable,
        renditions: [PASSTHROUGH_RENDITION],
        archive: this.archive([{ rendition: PASSTHROUGH_RENDITION, mtxPath: ingestPath }]),
        // The encoder's audio is copied as it is; a silent stream's chunks fail and get empty captions.
        captionsRendition: PASSTHROUGH_RENDITION,
      };
      return this.output;
    }

    const source = await (this.deps.probe ?? defaultProbe)(options.inputUrl);
    const variants = liveVariants(source, this.deps.maxHeight);
    const renditions = variants.map((variant) => variant.name);
    console.log("%s %sp input, renditions %s", this.tag, String(source.height), renditions.join(", "));
    if (lowLatency) {
      // Low latency (option A): the ladder goes back into MediaMTX, which packages LL-HLS; the
      // master playlist on disk only tells the API which renditions there are.
      await writeFile(path.join(this.directory, MASTER_PLAYLIST), lowLatencyMaster(variants, source.hasAudio));
      const archived = renditions.map((rendition) => ({
        rendition,
        mtxPath: `live/${this.data.streamId}/${rendition}`,
      }));
      const paths = archived.map((entry) => entry.mtxPath);
      this.output = {
        args: buildLowLatencyLiveArgs(options, variants, source.hasAudio, (name) =>
          lowLatency.publishUrl(this.data, name),
        ),
        isPlayable: () => mediaMtxIsPlayable(lowLatency.hls, paths),
        // Nothing of the HLS goes to the folder: MediaMTX packages it.
        renditions: [],
        archive: this.archive(archived),
        // No segments of its own to transcribe: live captions are standard latency only (the API says so).
        captionsRendition: null,
      };
      return this.output;
    }
    this.output = {
      args: buildStandardLiveArgs(options, variants, source.hasAudio),
      isPlayable: () => outputIsPlayable(this.directory, renditions),
      renditions,
      captionsRendition: source.hasAudio ? smallestRendition(variants) : null,
    };
    return this.output;
  }

  /**
   * A low-latency session with a DVR window keeps the window's segments of MediaMTX on disk
   * (MediaMTX only holds a few seconds); without one, MediaMTX's window is all viewers get.
   */
  private archive(paths: ArchivedPath[]): LowLatencyArchive | undefined {
    const lowLatency = this.lowLatency();
    const windowSeconds = this.data.dvrWindowSeconds ?? 0;
    if (lowLatency === undefined || windowSeconds <= 0) return undefined;
    return new LowLatencyArchive(paths, {
      hls: lowLatency.hls,
      directory: this.directory,
      windowSeconds,
      fetchImpl: this.deps.lowLatency?.fetchImpl,
    });
  }

  /** A low-latency session's MediaMTX (its ingest server's): where it publishes and reads LL-HLS. */
  private lowLatency():
    | { publishUrl: (session: LiveJobData, rendition: string) => string; hls: MediaMtxHls }
    | undefined {
    const deps = this.deps.lowLatency;
    if (this.data.latency !== "low" || deps === undefined) return undefined;
    return { publishUrl: deps.publishUrl, hls: deps.hls(this.data) };
  }

  /** Copy what MediaMTX completed since the last time, for the DVR window (low latency only). */
  async archiveLowLatency(): Promise<void> {
    await this.output?.archive?.poll();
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
      console.warn("%s live captions are on, but the session has no audio of its own (none, or low latency)", this.tag);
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
    if (!this.playable) this.playable = await this.output.isPlayable();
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

/** Copy MediaMTX's new segments now and then, for the DVR window of a low-latency session. */
function watchArchive(session: LiveSession): () => void {
  let archiving = false;
  const timer = setInterval(() => {
    if (archiving) return;
    archiving = true;
    session
      .archiveLowLatency()
      .catch((error: unknown) => {
        console.error("%s could not copy MediaMTX's segments for the DVR window; retrying", session.tag, error);
      })
      .finally(() => {
        archiving = false;
      });
  }, session.deps.archiveIntervalMs ?? DEFAULT_ARCHIVE_INTERVAL_MS);
  return () => {
    clearInterval(timer);
  };
}

/** The cleanups waiting out their linger, so a shutdown can run them at once (LIVE-11). */
const pendingCleanups = new Map<NodeJS.Timeout, () => Promise<void>>();

/**
 * Run every cleanup still waiting out its linger now: on shutdown the timers would never fire, and
 * the session folders would stay on the volume.
 */
export async function runPendingCleanups(): Promise<void> {
  const cleanups = [...pendingCleanups];
  pendingCleanups.clear();
  for (const [timer] of cleanups) clearTimeout(timer);
  await Promise.all(cleanups.map(([, cleanup]) => cleanup()));
}

/** After the linger, stop serving the session, drop the owner registration and delete the files. */
function scheduleCleanup(session: LiveSession, claim: StreamClaim): void {
  const { deps, data, directory } = session;
  const cleanup = async (): Promise<void> => {
      try {
        // A reconnect within the window may already serve the stream from the session's next connection.
        if (deps.files.sessionOf(data.streamId) === session.connectionId) {
          deps.files.withdraw(data.streamId, session.connectionId);
          await releaseStream(deps.redis, claim);
        }
        await rm(directory, { recursive: true, force: true });
      } catch (error) {
        console.error("%s could not clean up after the session", session.tag, error);
      }
  };
  const timer = setTimeout(() => {
    pendingCleanups.delete(timer);
    void cleanup();
  }, deps.lingerMs ?? DEFAULT_LINGER_MS);
  timer.unref();
  pendingCleanups.set(timer, cleanup);
}

/** Forward the session to its simulcast targets, each by its own FFmpeg, alongside the HLS output. */
function startSimulcast(session: LiveSession): SessionSimulcast {
  const { deps, data } = session;
  const simulcast = new SessionSimulcast({
    api: deps.api,
    sessionId: data.sessionId,
    inputUrl: deps.inputUrl(data),
    browserSource: data.protocol === "webrtc",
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
  const claim: StreamClaim = { streamId: data.streamId, baseUrl: deps.baseUrl, run: randomUUID() };
  await claimStream(deps.redis, claim, ownerTtl);
  const stopHeartbeat = startHeartbeat(async () => {
    if (await refreshClaim(deps.redis, claim, ownerTtl)) return;
    // Another run serves the stream now (this job stalled and was run again): stop, or two FFmpegs
    // would write the stream and simulcast it twice (LIVE-23).
    console.warn("%s another run claimed the stream; stopping", session.tag);
    end.supersede();
  }, deps.ownerRefreshMs ?? OWNER_REFRESH_MS);
  const stopReadiness = watchReadiness(session);
  const stopPruning = watchDisk(session);
  const stopArchiving = watchArchive(session);
  const simulcast = startSimulcast(session);
  // Once ingest says the session is over, a target's dropped input is the end, not a failure to retry.
  const cancelSimulcastStop = end.onAnnounced(() => {
    void simulcast.stop();
  });
  console.log(
    "%s started (%s, %s latency, DVR window %d s)",
    session.tag,
    data.mode,
    data.latency ?? "standard",
    data.dvrWindowSeconds ?? 0,
  );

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
    stopArchiving();
    cancelSimulcastStop();
    await Promise.all([simulcast.stop(), session.stopCaptions()]);
    await stopHeartbeat();
    end.close();
    scheduleCleanup(session, claim);
  }
}

/** The BullMQ processor of the `live` queue. */
export function createLiveProcessor(deps: LiveWorkerDeps): (job: Job<LiveJobData>) => Promise<LiveJobResult> {
  return (job) => runLiveSession(job.data, deps);
}
