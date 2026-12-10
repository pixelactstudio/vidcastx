/** Played seconds gathered before a report goes out on its own. */
export const WATCH_REPORT_SECONDS = 15;

/** A jump in the playhead larger than this is a seek, not playing. */
const MAX_STEP_SECONDS = 2;

/** What measuring watch time needs: where to report it and how. */
export interface WatchMeterOptions {
  /** `POST /api/v1/playback/:playbackId/watch`, with `?token=` for a signed video. */
  url: string;
  /** The viewer's anonymous ID, the one the view beacon sends. */
  viewerId: () => string;
  /** The site the viewer came from: the embedding page for an embed. Empty: none. */
  referrer?: string;
  /** Defaults to `fetch`; tests pass a fake. */
  fetch?: typeof fetch;
}

/** The watch time of one video on one page. */
export interface WatchMeter {
  /** Call on every `timeupdate` while playing, with the playhead. */
  progressed: (currentTime: number, duration: number) => void;
  /** Sends what is gathered now: on pause, at the end (`ended`), or when the page goes away. */
  flush: (ended?: boolean) => void;
}

/** The watch route next to the views route, keeping its token. */
export function watchUrl(viewsUrl: string): string {
  const url = new URL(viewsUrl);
  url.pathname = url.pathname.replace(/\/views$/, "/watch");
  return url.toString();
}

/** The host name of a referrer URL, or null for none or one that is not http(s). */
export function referrerHost(referrer: string | undefined): string | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    return url.protocol === "https:" || url.protocol === "http:" ? url.hostname : null;
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}

/**
 * Measures how long a video is played (not how long it is open) and reports
 * it in small amounts, so closing the page loses at most a few seconds.
 * Seeks are not counted. Reports go out with `keepalive` and without
 * cookies; a failed one is logged and never interrupts the video.
 */
export function createWatchMeter(options: WatchMeterOptions): WatchMeter {
  const send = options.fetch ?? globalThis.fetch.bind(globalThis);
  const referrer = referrerHost(options.referrer);
  let lastTime: number | null = null;
  let pending = 0;
  let position = 0;
  let length = 0;
  let completed = false;

  function report(ended: boolean): void {
    const seconds = Math.round(pending);
    const finishing = ended && !completed;
    if (seconds <= 0 && !finishing) return;
    pending -= seconds;
    if (finishing) completed = true;
    const body = {
      viewerId: options.viewerId(),
      seconds,
      position: Math.round(position),
      ...(Number.isFinite(length) && length > 0 ? { duration: Math.round(length) } : {}),
      ...(finishing ? { ended: true } : {}),
      ...(referrer ? { referrer } : {}),
    };
    send(options.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "omit",
    }).then(
      (response) => {
        if (!response.ok) console.error(`could not report watch time: the API answered ${String(response.status)}`);
      },
      (error: unknown) => {
        console.error("could not report watch time", error);
      },
    );
  }

  return {
    progressed(currentTime, duration) {
      position = currentTime;
      length = duration;
      if (lastTime !== null) {
        const step = currentTime - lastTime;
        if (step > 0 && step <= MAX_STEP_SECONDS) pending += step;
      }
      lastTime = currentTime;
      if (pending >= WATCH_REPORT_SECONDS) report(false);
    },
    flush(ended = false) {
      // A pause breaks the run: the next timeupdate starts a new one.
      lastTime = null;
      report(ended);
    },
  };
}
