import type { LiveRecordingJobData } from "@vidcastx/queue/types";
import type { redis } from "@vidcastx/redis";

import { Worker } from "@vidcastx/queue";
import { QUEUES } from "@vidcastx/queue/types";

import type { RecordingDeps } from "./process-recording";
import { createRecordingProcessor, reportIfOutOfAttempts } from "./process-recording";

/**
 * The worker of the `live-recording` queue: ended sessions' recordings,
 * MediaMTX's segments on the shared volume, joined and uploaded to `raw/`.
 * A job that runs out of attempts fails its video.
 */
export function startRecordingWorker(
  deps: RecordingDeps,
  options: { connection: typeof redis; concurrency: number },
): Worker<LiveRecordingJobData> {
  const worker = new Worker<LiveRecordingJobData>(QUEUES.LIVE_RECORDING, createRecordingProcessor(deps), options);
  worker.on("failed", (job, error) => {
    console.error("[live] Recording job %s failed", String(job?.id), error);
    reportIfOutOfAttempts(job, error, deps.api).catch((reportError: unknown) => {
      console.error("[live] Could not report the failed recording %s", String(job?.id), reportError);
    });
  });
  return worker;
}
