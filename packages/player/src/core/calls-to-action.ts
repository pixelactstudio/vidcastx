/**
 * Calls to action (MKT-24): a message and a button over the video for a time range (`overlay`), or
 * on the end screen (`end`). The API sends them in the playback metadata.
 */

export type CallToActionPlacement = "overlay" | "end";

export interface CallToAction {
  id: string;
  placement: CallToActionPlacement;
  text: string;
  buttonLabel: string;
  /** An http(s) URL, opened in a new tab. */
  url: string;
  /** Overlay: when it appears (seconds). */
  startSeconds: number | null;
  /** Overlay: when it goes away (seconds); null: until the video ends. */
  endSeconds: number | null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The URL when it is an absolute http(s) URL, else null: a call to action never runs script. */
export function safeLink(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
}

function seconds(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function readOne(entry: unknown): CallToAction | null {
  if (!isObject(entry)) return null;
  const { id, placement, text, buttonLabel, url } = entry;
  if (typeof id !== "string" || (placement !== "overlay" && placement !== "end")) return null;
  if (typeof text !== "string" || typeof buttonLabel !== "string" || buttonLabel.trim() === "") return null;
  const link = typeof url === "string" ? safeLink(url) : null;
  if (!link) return null;
  const startSeconds = seconds(entry.startSeconds);
  if (placement === "overlay" && startSeconds === null) return null;
  return { id, placement, text, buttonLabel, url: link, startSeconds, endSeconds: seconds(entry.endSeconds) };
}

/** The usable calls to action of a metadata response; malformed ones are skipped. */
export function readCallsToAction(value: unknown): CallToAction[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    const cta = readOne(entry);
    return cta ? [cta] : [];
  });
}

/** The overlay to show at `time` (seconds), the latest-starting one when several overlap; null for none. */
export function overlayAt(ctas: readonly CallToAction[], time: number): CallToAction | null {
  let shown: CallToAction | null = null;
  for (const cta of ctas) {
    if (cta.placement !== "overlay" || cta.startSeconds === null || time < cta.startSeconds) continue;
    if (cta.endSeconds !== null && time >= cta.endSeconds) continue;
    if (!shown || (shown.startSeconds ?? 0) <= cta.startSeconds) shown = cta;
  }
  return shown;
}

/** The end-screen call to action, if the video has one. */
export function endCallToAction(ctas: readonly CallToAction[]): CallToAction | null {
  return ctas.find((cta) => cta.placement === "end") ?? null;
}
