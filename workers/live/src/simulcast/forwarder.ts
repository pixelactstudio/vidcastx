import { spawn } from "node:child_process";

import type { LiveApi, SimulcastTargetStatus } from "../api";
import type { RunningFfmpeg, SpawnFfmpeg } from "../ffmpeg/process";
import type { RestartPolicy } from "../restart-policy";
import { redactSecret } from "../ffmpeg/live-args";
import { startFfmpeg } from "../ffmpeg/process";
import { retryDecision } from "./retry-policy";
import { buildSimulcastArgs } from "./simulcast-args";

/** FFmpeg with stdout piped: the forwarder reads `-progress` from it. */
export const spawnForwarder: SpawnFfmpeg = (args) => spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });

/**
 * After a drop, how long the forwarder waits before saying `retrying`. When
 * the encoder leaves, the input ends a moment before ingest announces the
 * session's end; the pause keeps that from looking like a dropped target.
 */
const REPORT_DROP_AFTER_MS = 1000;

export interface ForwarderTarget {
  id: string;
  publishUrl: string;
  streamKey: string;
  /** Counted up by the API when someone asks to reconnect the target: a change restarts the forwarder (KNOWN-05). */
  reconnects?: number;
}

export interface ForwarderOptions {
  api: Pick<LiveApi, "reportSimulcastTarget">;
  sessionId: string;
  /** `rtsp://…` of the stream on MediaMTX, with the read credentials. */
  inputUrl: string;
  /** The session comes from a browser (WHIP): its VP8/Opus is re-encoded for RTMP. */
  browserSource?: boolean;
  /** Scrubs the read secret; the forwarder adds the target's key and publish URL. */
  redact: (text: string) => string;
  policy: RestartPolicy;
  spawn?: SpawnFfmpeg;
  /** Prefix of every log line. */
  tag: string;
}

/**
 * Forwards a live session to one simulcast target: runs FFmpeg (a copy, no
 * re-encode), says `starting`, then `live` once the target accepted the
 * stream. When the connection drops it says `retrying` and tries again
 * with backoff (`SIMULCAST_RETRY_POLICY`); after too many failures in a row
 * it says `failed` and stops. `stop()` ends it and says `idle`.
 */
export class SimulcastForwarder {
  readonly target: ForwarderTarget;
  private readonly options: ForwarderOptions;
  private readonly redact: (text: string) => string;
  private stopping = false;
  private ffmpeg: RunningFfmpeg | undefined;
  private wake: (() => void) | undefined;
  private done: Promise<void> = Promise.resolve();
  /** The last status sent, so repeats are not sent again. */
  private reported: SimulcastTargetStatus | undefined;
  /** Reports go out one after another, in order (`live` comes from FFmpeg's output, the rest from the loop). */
  private reports: Promise<void> = Promise.resolve();

  constructor(target: ForwarderTarget, options: ForwarderOptions) {
    this.target = target;
    this.options = options;
    const { streamKey, publishUrl } = target;
    this.redact = (text) =>
      [publishUrl, encodeURI(publishUrl), streamKey, encodeURIComponent(streamKey)].reduce(
        (scrubbed, secret) => redactSecret(scrubbed, secret),
        options.redact(text),
      );
  }

  get tag(): string {
    return `${this.options.tag} [simulcast ${this.target.id}]`;
  }

  start(): void {
    this.done = this.run().catch((error: unknown) => {
      console.error("%s stopped unexpectedly", this.tag, error);
    });
  }

  /** Stop forwarding, and say `idle` unless the target had already failed. */
  async stop(): Promise<void> {
    this.stopping = true;
    this.wake?.();
    this.ffmpeg?.stop(0);
    await this.done;
  }

  private report(status: SimulcastTargetStatus, error?: string): Promise<void> {
    this.reports = this.reports.then(async () => this.send(status, error));
    return this.reports;
  }

  private async send(status: SimulcastTargetStatus, error?: string): Promise<void> {
    if (status === this.reported && error === undefined) return;
    try {
      const result = await this.options.api.reportSimulcastTarget(
        this.options.sessionId,
        this.target.id,
        status,
        error === undefined ? undefined : this.redact(error),
      );
      this.reported = status;
      if (result === "conflict") console.warn('%s the API refused "%s": the session has ended', this.tag, status);
    } catch (error_) {
      // A status report is information, not control: forwarding carries on without it.
      console.error('%s could not report "%s"', this.tag, status, error_);
    }
  }

  /** Wait `ms`, or less if the forwarder is stopped meanwhile. */
  private async pause(ms: number): Promise<void> {
    if (this.stopping) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.wake = undefined;
        resolve();
      }, ms);
      this.wake = () => {
        clearTimeout(timer);
        this.wake = undefined;
        resolve();
      };
    });
  }

  /** One FFmpeg run, until it exits; says `live` at its first progress report. */
  private async runOnce(): Promise<{ ranMs: number; reason: string }> {
    const args = buildSimulcastArgs(this.options.inputUrl, this.target.publishUrl, {
      browserSource: this.options.browserSource,
    });
    const ffmpeg = startFfmpeg(args, { spawn: this.options.spawn ?? spawnForwarder, redact: this.redact });
    this.ffmpeg = ffmpeg;
    let live = false;
    ffmpeg.child.stdout?.on("data", (chunk: Buffer) => {
      if (live || !chunk.toString().includes("progress=")) return;
      live = true;
      console.log("%s live", this.tag);
      void this.report("live");
    });
    if (this.stopping) ffmpeg.stop(0);
    const exit = await ffmpeg.exited;
    this.ffmpeg = undefined;
    return { ranMs: exit.ranMs, reason: exit.reason };
  }

  /** `stop()` may run during any await, so the loop reads the flag through a call TypeScript does not narrow. */
  private isStopping(): boolean {
    return this.stopping;
  }

  private async run(): Promise<void> {
    let failures = 0;
    while (!this.isStopping()) {
      await this.report("starting");
      const run = await this.runOnce();
      if (this.isStopping()) break;

      const decision = retryDecision(failures, run.ranMs, this.options.policy);
      failures = decision.failures;
      if (decision.giveUp) {
        console.error("%s giving up after %s failures in a row: %s", this.tag, String(failures), run.reason);
        await this.report("failed", `${String(failures)} failures in a row; last: ${run.reason}`);
        return;
      }
      await this.pause(Math.min(REPORT_DROP_AFTER_MS, decision.delayMs));
      if (this.isStopping()) break;
      console.warn("%s %s (failure %s, retrying)", this.tag, run.reason, String(failures));
      await this.report("retrying", run.reason);
      await this.pause(Math.max(0, decision.delayMs - REPORT_DROP_AFTER_MS));
    }
    await this.report("idle");
  }
}
