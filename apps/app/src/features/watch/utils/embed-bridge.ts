import { z } from "zod";

/** Version of the embed's postMessage protocol; bumped only for a breaking change. */
export const EMBED_PROTOCOL_VERSION = 1;
const SOURCE = "vidcastx";

/** Events the embed posts to the page that frames it. */
export type EmbedEvent =
  | "ready"
  | "play"
  | "pause"
  | "ended"
  | "timeupdate"
  | "seeking"
  | "seeked"
  | "volumechange"
  | "ratechange"
  | "waiting"
  | "playing"
  | "qualitychange"
  | "progress"
  | "chapterchange"
  | "calltoaction"
  | "error"
  | "state";

/** One message the embed posts: always `{ source: "vidcastx", version, event, data }`. */
export interface EmbedMessage {
  source: typeof SOURCE;
  version: typeof EMBED_PROTOCOL_VERSION;
  event: EmbedEvent;
  data: Record<string, string | number | boolean | null>;
}

export function embedMessage(event: EmbedEvent, data: EmbedMessage["data"] = {}): EmbedMessage {
  return { source: SOURCE, version: EMBED_PROTOCOL_VERSION, event, data };
}

const Envelope = z.object({ source: z.literal(SOURCE) });

const CommandSchema = z.discriminatedUnion("command", [
  z.object({ command: z.literal("play") }),
  z.object({ command: z.literal("pause") }),
  z.object({ command: z.literal("mute") }),
  z.object({ command: z.literal("unmute") }),
  z.object({ command: z.literal("getState") }),
  z.object({ command: z.literal("seek"), value: z.number().nonnegative() }),
  z.object({ command: z.literal("setVolume"), value: z.number().min(0).max(1) }),
  z.object({ command: z.literal("setPlaybackRate"), value: z.number().min(0.25).max(4) }),
]);

/** A command the framing page sent: `{ source: "vidcastx", command, value? }`. */
export type EmbedCommand = z.infer<typeof CommandSchema>;

function decode(data: unknown): unknown {
  if (typeof data !== "string") return data;
  try {
    return JSON.parse(data);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

/** The command in a `message` event's data, or null when it is not one of ours (or not valid). */
export function parseEmbedCommand(data: unknown): EmbedCommand | null {
  const value = decode(data);
  if (!Envelope.safeParse(value).success) return null;
  const command = CommandSchema.safeParse(value);
  return command.success ? command.data : null;
}

/** Lets one event through per `intervalMs`, so `timeupdate` does not flood the framing page. */
export class TimeThrottle {
  readonly #intervalMs: number;
  #last = Number.NEGATIVE_INFINITY;

  constructor(intervalMs: number) {
    this.#intervalMs = intervalMs;
  }

  /** Whether an event at `now` (ms) goes out. */
  take(now: number): boolean {
    if (now - this.#last < this.#intervalMs) return false;
    this.#last = now;
    return true;
  }
}

/**
 * The origin of the page that frames the embed, to post to it and no one else: Chrome and Safari list it
 * in `location.ancestorOrigins`, other browsers send it as the referrer. Null when neither says (a
 * `no-referrer` policy); the embed then learns it from the first command the page sends.
 */
export function framingOrigin(ancestorOrigins: readonly string[] | undefined, referrer: string): string | null {
  const ancestor = ancestorOrigins?.[0];
  if (ancestor && ancestor !== "null") return ancestor;
  if (!referrer) return null;
  try {
    const { origin } = new URL(referrer);
    return origin === "null" ? null : origin;
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}
