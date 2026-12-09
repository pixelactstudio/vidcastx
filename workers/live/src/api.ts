import type { MachineClient } from "@vidcastx/m2m";

import { MachineApiError } from "@vidcastx/m2m";

/** What the live worker tells the API about a session (`/api/internal/live/sessions/:id/...`). */
export interface LiveApi {
  /** The first segments exist. `conflict`: the session ended meanwhile, or the stream cannot go active. */
  markActive: (sessionId: string) => Promise<"active" | "conflict">;
  /** FFmpeg kept failing; the session ends with reason `error`. */
  markErrored: (sessionId: string, reason: string) => Promise<void>;
  /**
   * The session's recording is in its video's `raw/` key (`uploaded`), or
   * could not be saved (`failed`). `gone`: the API no longer expects it (the
   * video was deleted, or is not the session's recording).
   */
  reportRecording: (sessionId: string, videoId: string, report: RecordingReport) => Promise<"reported" | "gone">;
}

export type RecordingReport = { outcome: "uploaded" } | { outcome: "failed"; reason: string };

export function createLiveApi(client: Pick<MachineClient, "request">): LiveApi {
  return {
    async markActive(sessionId) {
      try {
        await client.request(`/api/internal/live/sessions/${encodeURIComponent(sessionId)}/active`, {
          method: "POST",
        });
        return "active";
      } catch (error) {
        if (error instanceof MachineApiError && error.status === 409) return "conflict";
        throw error;
      }
    },
    async markErrored(sessionId, reason) {
      await client.request(`/api/internal/live/sessions/${encodeURIComponent(sessionId)}/errored`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.slice(0, 1000) }),
      });
    },
    async reportRecording(sessionId, videoId, report) {
      const body =
        report.outcome === "failed"
          ? { videoId, outcome: report.outcome, reason: report.reason.slice(0, 1000) }
          : { videoId, outcome: report.outcome };
      try {
        await client.request(`/api/internal/live/sessions/${encodeURIComponent(sessionId)}/recording`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        return "reported";
      } catch (error) {
        if (error instanceof MachineApiError && (error.status === 404 || error.status === 409)) return "gone";
        throw error;
      }
    },
  };
}
