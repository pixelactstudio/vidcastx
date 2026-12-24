/** How often a running job tells the API it is alive. Keep well below the API's stale-job timeout. */
export const HEARTBEAT_INTERVAL_MS = 60_000;

/**
 * Call `beat` every `intervalMs` until the returned `stop` is called.
 *
 * The API's reaper treats a video that has not been updated for a while as
 * abandoned, so a long transcode must keep touching it. A failed beat is
 * logged and the next one tries again; beats never overlap.
 *
 * `stop` settles only once a beat already in flight has finished, so a caller
 * that awaits it before its final report never has a late beat land after it.
 *
 * With `isAlive`, a beat is only sent when it answers true: a job whose work
 * has stopped moving (a hung FFmpeg, a stuck read) stops beating, so the
 * API's reaper can take the video back instead of the job holding it forever.
 */
export function startHeartbeat(
  beat: () => Promise<void>,
  intervalMs: number = HEARTBEAT_INTERVAL_MS,
  isAlive: () => Promise<boolean> = () => Promise.resolve(true),
): () => Promise<void> {
  let inFlight: Promise<void> | undefined;

  const beatIfAlive = async (): Promise<void> => {
    if (await isAlive()) await beat();
    else console.warn("[Heartbeat] The job made no progress since the last beat; not reporting it alive.");
  };

  const timer = setInterval(() => {
    if (inFlight) return;
    inFlight = beatIfAlive()
      .catch((error: unknown) => {
        console.error("[Heartbeat] Could not report progress to the API:", error);
      })
      .finally(() => {
        inFlight = undefined;
      });
  }, intervalMs);

  return () => {
    clearInterval(timer);
    return inFlight ?? Promise.resolve();
  };
}
