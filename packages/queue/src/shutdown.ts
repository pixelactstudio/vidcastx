import type { Worker } from "bullmq";

const DEFAULT_GRACE_MS = 30_000;

/**
 * Stop a worker from taking new jobs and wait for the running ones to finish,
 * giving up after `graceMs`. A job still running at that point is abandoned:
 * its lock expires and BullMQ treats it as stalled, so it is retried.
 *
 * `close(true)` is deliberately not used — it skips waiting, which would kill
 * every in-flight transcode on a routine deploy.
 */
export async function drainWorker(worker: Pick<Worker, "close">, graceMs: number): Promise<"drained" | "timed-out"> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<"timed-out">((resolve) => {
    timer = setTimeout(() => {
      resolve("timed-out");
    }, graceMs);
  });
  const drained = worker.close(false).then(
    () => "drained" as const,
    (error: unknown) => {
      console.error("[shutdown] worker.close failed:", error);
      return "drained" as const;
    },
  );

  try {
    return await Promise.race([drained, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Register SIGINT/SIGTERM/SIGHUP handlers that drain the worker once.
 *
 * BullMQ locks workers with a TTL-based Redis key. If the process dies without
 * closing the worker, the lock sits in Redis for `lockDuration` and blocks
 * any other worker from picking up the in-flight job until it expires — so we
 * close cleanly, waiting up to `graceMs` for running jobs.
 *
 * Standard BullMQ shutdown pattern: https://docs.bullmq.io/guide/going-to-production
 */
export interface WorkerShutdownOptions {
  label?: string;
  graceMs?: number;
  /**
   * Runs when the grace period ran out with jobs still going, just before the
   * process exits: the transcoder kills its FFmpeg children there, so none
   * is left running without its job.
   */
  onGraceElapsed?: () => void;
}

export function registerWorkerShutdown(
  worker: Pick<Worker, "close" | "name">,
  { label = worker.name, graceMs = DEFAULT_GRACE_MS, onGraceElapsed }: WorkerShutdownOptions = {},
): void {
  let shuttingDown = false;

  async function handle(signal: NodeJS.Signals): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    console.warn(`[${label}] ${signal} received — finishing in-flight jobs (up to ${String(graceMs / 1000)}s)`);
    const outcome = await drainWorker(worker, graceMs);
    if (outcome === "timed-out") {
      console.warn(`[${label}] grace period elapsed; unfinished jobs will be retried after their lock expires`);
      onGraceElapsed?.();
    }
    process.exit(0);
  }

  process.once("SIGINT", () => void handle("SIGINT"));
  process.once("SIGTERM", () => void handle("SIGTERM"));
  process.once("SIGHUP", () => void handle("SIGHUP"));
}
