import { MachineClient } from "@vidcastx/m2m";

import { env } from "./env";
import { logger } from "./log";
import { withRetry } from "./retry";

const m2mClient = new MachineClient({
  apiUrl: env.API_URL,
  clientId: env.TRANSCODER_ID,
  clientSecret: env.TRANSCODER_SECRET,
});

export interface StatusDetails {
  errorReason?: string;
  thumbnailKey?: string;
  previewKey?: string;
  playbackKey?: string;
  audioKey?: string;
  storyboardKey?: string;
  duration?: number;
  resolution?: string;
}

export interface ReportOptions {
  /**
   * Send again with backoff while the API is unreachable or failing (about
   * five minutes): losing a finished transcode to an API restart would redo
   * hours of encoding. Heartbeats leave it off; the next beat is the retry.
   */
  retry?: boolean;
}

function retried<T>(operation: () => Promise<T>, what: string, options: ReportOptions): Promise<T> {
  if (options.retry === false) return operation();
  return withRetry(operation, {
    onRetry: (error, attempt) => {
      logger.warn("API report failed, retrying", { what, attempt, error });
    },
  });
}

export async function notifyApiStatus(
  videoId: string,
  status: "processing" | "ready" | "failed",
  data?: StatusDetails,
  options: ReportOptions = {},
): Promise<void> {
  try {
    await retried(
      () =>
        m2mClient.request(`/api/internal/videos/${videoId}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status, ...data }),
        }),
      `status ${status}`,
      options,
    );
    logger.debug("reported status", { videoId, status });
  } catch (error) {
    logger.error("could not report status to the API", { videoId, status, error });
    throw error; // Throw so BullMQ knows the job ultimately failed to report back
  }
}

/** Record the storyboard of a ready video (a storyboard-only job); the video's status is left alone. */
export async function notifyApiStoryboard(videoId: string, storyboardKey: string): Promise<void> {
  try {
    await retried(
      () =>
        m2mClient.request(`/api/internal/videos/${videoId}/storyboard`, {
          method: "PUT",
          body: JSON.stringify({ storyboardKey }),
        }),
      "storyboard",
      {},
    );
    logger.debug("recorded the storyboard", { videoId });
  } catch (error) {
    logger.error("could not record the storyboard", { videoId, error });
    throw error;
  }
}
