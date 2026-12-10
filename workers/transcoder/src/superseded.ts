import { MachineApiError } from "@vidcastx/m2m";

/**
 * True when the API refused a status report because the video is no longer
 * this job's to report on: it moved on (409, e.g. the reaper re-queued it or
 * another job finished it) or is gone (404). Retrying cannot help, so the job
 * should stop quietly instead of failing.
 */
export function isSupersededReport(error: unknown): boolean {
  return error instanceof MachineApiError && (error.status === 409 || error.status === 404);
}
