import type { TranscodeJobData } from "@vidcastx/queue/types";
import type { Job } from "bullmq";

import { logger } from "./log";

/**
 * Add a line to the job's own log, which the studio shows as "View job log".
 * Members read it: say what happened, never a storage key, a path or FFmpeg's
 * raw output. A line that cannot be written is only logged.
 */
export async function note(job: Job<TranscodeJobData>, message: string): Promise<void> {
  try {
    await job.log(`${new Date().toISOString()} ${message}`);
  } catch (error) {
    logger.warn("could not write the job log", { jobId: job.id, error });
  }
}
