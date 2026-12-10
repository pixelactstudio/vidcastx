import { referrerHost } from "./watch-meter";

/** What reporting a view needs: where to send it and how. */
export interface ViewBeaconOptions {
  /** `POST /api/v1/playback/:playbackId/views`, with `?token=` for a signed video. */
  url: string;
  /** The viewer's anonymous ID (read lazily, on the first report). */
  viewerId: () => string;
  /** The page the viewer came from (`document.referrer`); only its host name is sent. */
  referrer?: string;
  /** Defaults to `fetch`; tests pass a fake. */
  fetch?: typeof fetch;
}

/**
 * Builds the view beacon of one video: the returned function is safe to call
 * on every `play`, and only the first call reaches the API (which also
 * dedupes a viewer for 30 minutes). The request survives the page closing
 * (`keepalive`). A failed count is logged and never interrupts the video.
 * Resolves to whether this call sent the report.
 */
export function createViewBeacon(options: ViewBeaconOptions): () => Promise<boolean> {
  let sent = false;
  const send = options.fetch ?? globalThis.fetch.bind(globalThis);
  const referrer = referrerHost(options.referrer);

  return async function reportView(): Promise<boolean> {
    if (sent) return false;
    sent = true;
    try {
      const response = await send(options.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ viewerId: options.viewerId(), ...(referrer ? { referrer } : {}) }),
        keepalive: true,
        credentials: "omit",
      });
      if (!response.ok) console.error(`could not count the view: the API answered ${String(response.status)}`);
    } catch (error) {
      console.error("could not count the view", error);
    }
    return true;
  };
}
