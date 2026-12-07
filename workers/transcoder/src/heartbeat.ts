/** How often a running job tells the API it is alive. Keep well below the API's stale-job timeout. */
export const HEARTBEAT_INTERVAL_MS = 60_000;

/**
 * Call `beat` every `intervalMs` until the returned `stop` is called.
 *
 * The API's reaper treats a video that has not been updated for a while as
 * abandoned, so a long transcode must keep touching it. A failed beat is
 * logged and the next one tries again; beats never overlap.
 */
export function startHeartbeat(beat: () => Promise<void>, intervalMs: number = HEARTBEAT_INTERVAL_MS): () => void {
  let inFlight = false;

  const timer = setInterval(() => {
    if (inFlight) return;
    inFlight = true;
    beat()
      .catch((error: unknown) => {
        console.error("[Heartbeat] Could not report progress to the API:", error);
      })
      .finally(() => {
        inFlight = false;
      });
  }, intervalMs);

  return () => {
    clearInterval(timer);
  };
}
