/** A played stretch, `[start, end]` in seconds. */
export type PlayedRange = [number, number];

/** A jump larger than this between two time updates is a seek, not playback. */
const MAX_STEP_SECONDS = 2;

/** Positions this close to either end do not offer to resume. */
const RESUME_MARGIN_SECONDS = 5;

/**
 * Collects what a viewer actually plays from the player's time updates: consecutive small steps
 * extend the current range, a seek starts a new one. `take()` hands over what was played since
 * the last report.
 */
export class PlayedRanges {
  #ranges: PlayedRange[] = [];
  #last: number | null = null;

  /** One time update of the player, in seconds. */
  update(time: number): void {
    const last = this.#last;
    this.#last = time;
    if (last === null) return;
    const step = time - last;
    if (step <= 0 || step > MAX_STEP_SECONDS) return;
    const current = this.#ranges.at(-1);
    if (current?.[1] === last) current[1] = time;
    else this.#ranges.push([last, time]);
  }

  /** The ranges played since the last call, and forget them. */
  take(): PlayedRange[] {
    const taken = this.#ranges;
    this.#ranges = [];
    // A range still growing continues from where it was handed over.
    return taken;
  }

  get position(): number {
    return this.#last ?? 0;
  }
}

/** Where to offer resuming, or null: not near the start, not at the end. */
export function resumePoint(position: number | null | undefined, duration: number | null): number | null {
  if (position === null || position === undefined || position < RESUME_MARGIN_SECONDS) return null;
  if (duration !== null && position > duration - RESUME_MARGIN_SECONDS) return null;
  return position;
}

const STORAGE_PREFIX = "vidcastx:resume:";

/** The position this browser last saved for a video (anonymous resume), or null. */
export function readSavedPosition(storage: Pick<Storage, "getItem"> | null, playbackId: string): number | null {
  try {
    const value = Number(storage?.getItem(STORAGE_PREFIX + playbackId));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch (error) {
    // Storage can be blocked (private windows, sandboxed frames): resume is a convenience.
    console.warn("could not read the saved position", error);
    return null;
  }
}

export function savePosition(storage: Pick<Storage, "setItem"> | null, playbackId: string, position: number): void {
  try {
    storage?.setItem(STORAGE_PREFIX + playbackId, String(Math.floor(position)));
  } catch (error) {
    console.warn("could not save the position", error);
  }
}
