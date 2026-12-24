import { randomUUID } from "node:crypto";
import path from "node:path";

import { WORKSPACE_PREFIX } from "./scratch";

/**
 * Scratch directory for one job. Keyed by the BullMQ job id, not the video id:
 * two jobs for the same video (a duplicate, or a re-queued stale one) must not
 * share, and clean up, each other's files.
 */
export function jobWorkspacePath(tmpRoot: string, jobId: string | undefined): string {
  const unique = jobId ?? randomUUID();
  // The id is only a label; keep path separators and dots out of it.
  const label = unique.replaceAll(/[^\w-]/g, "_");
  return path.join(tmpRoot, `${WORKSPACE_PREFIX}${label}`);
}
