import type { MachineClient } from "@vidcastx/m2m";

import { MachineApiError } from "@vidcastx/m2m";

/** What the live worker tells the API about a session (`/api/internal/live/sessions/:id/...`). */
export interface LiveApi {
  /** The first segments exist. `conflict`: the session ended meanwhile, or the stream cannot go active. */
  markActive: (sessionId: string) => Promise<"active" | "conflict">;
  /** FFmpeg kept failing; the session ends with reason `error`. */
  markErrored: (sessionId: string, reason: string) => Promise<void>;
}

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
  };
}
