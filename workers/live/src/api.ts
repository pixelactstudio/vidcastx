import type { MachineClient } from "@vidcastx/m2m";
import { z } from "zod";

import { MachineApiError } from "@vidcastx/m2m";

/** A simulcast target's forwarding status, as the API stores it. */
export type SimulcastTargetStatus = "idle" | "starting" | "live" | "retrying" | "failed";

const SimulcastTargetsSchema = z.object({
  ended: z.boolean(),
  targets: z.array(
    // `reconnects` defaults for an API from before KNOWN-05.
    z.object({ id: z.string(), publishUrl: z.string(), streamKey: z.string(), reconnects: z.number().default(0) }),
  ),
});

/** Where to forward a session: `ended` means stop everything. Publish URLs and keys are secrets. */
export type SessionSimulcastTargets = z.infer<typeof SimulcastTargetsSchema>;

/** What the live worker tells the API about a session (`/api/internal/live/sessions/:id/...`). */
export interface LiveApi {
  /** The first segments exist. `conflict`: the session ended meanwhile, or the stream cannot go active. */
  markActive: (sessionId: string) => Promise<"active" | "conflict">;
  /** FFmpeg kept failing; the session ends with reason `error`. */
  markErrored: (sessionId: string, reason: string) => Promise<void>;
  /** The session's enabled simulcast targets, keys in clear. */
  simulcastTargets: (sessionId: string) => Promise<SessionSimulcastTargets>;
  /** One target's status. `conflict`: the session has ended, so only `idle` is accepted. */
  reportSimulcastTarget: (
    sessionId: string,
    targetId: string,
    status: SimulcastTargetStatus,
    error?: string,
  ) => Promise<"recorded" | "conflict">;
  /**
   * The session's recording is in its video's `raw/` key (`uploaded`), or
   * could not be saved (`failed`). `gone`: the API no longer expects it (the
   * video was deleted, or is not the session's recording).
   */
  reportRecording: (sessionId: string, videoId: string, report: RecordingReport) => Promise<"reported" | "gone">;
}

function sessionPath(sessionId: string): string {
  return `/api/internal/live/sessions/${encodeURIComponent(sessionId)}`;
}

export type RecordingReport = { outcome: "uploaded" } | { outcome: "failed"; reason: string };

export function createLiveApi(client: Pick<MachineClient, "request">): LiveApi {
  return {
    async markActive(sessionId) {
      try {
        await client.request(`${sessionPath(sessionId)}/active`, {
          method: "POST",
        });
        return "active";
      } catch (error) {
        if (error instanceof MachineApiError && error.status === 409) return "conflict";
        throw error;
      }
    },
    async markErrored(sessionId, reason) {
      await client.request(`${sessionPath(sessionId)}/errored`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.slice(0, 1000) }),
      });
    },
    async simulcastTargets(sessionId) {
      return SimulcastTargetsSchema.parse(await client.request(`${sessionPath(sessionId)}/simulcast-targets`));
    },
    async reportSimulcastTarget(sessionId, targetId, status, error) {
      try {
        await client.request(`${sessionPath(sessionId)}/simulcast-targets/${encodeURIComponent(targetId)}/status`, {
          method: "POST",
          body: JSON.stringify(error === undefined ? { status } : { status, error: error.slice(0, 1000) }),
        });
        return "recorded";
      } catch (error_) {
        if (error_ instanceof MachineApiError && error_.status === 409) return "conflict";
        throw error_;
      }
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
