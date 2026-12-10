import type { StructuredProvider, StructuredRequest, TranscriptSegment } from "./types";
import { formatTranscriptForPrompt } from "./insights";
import { estimateTokens } from "./insights-parts";

/** The model's reply to a structured request did not have the requested shape, twice. */
export class StructuredFormatError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "StructuredFormatError";
  }
}

export interface StructuredResult<T> {
  value: T;
  tokensUsed: number | null;
  outputTokens: number | null;
}

function add(total: number | null, more: number | null): number | null {
  return more === null ? total : (total ?? 0) + more;
}

function parseReply<T>(reply: string, parse: (json: unknown) => T | null): T | null {
  let json: unknown;
  try {
    json = JSON.parse(reply);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  return parse(json);
}

/**
 * One structured LLM call, checked with `parse` (null: the wrong shape). A
 * reply that is not usable gets a second call; the tokens of both count.
 */
export async function completeStructured<T>(
  provider: StructuredProvider,
  request: StructuredRequest,
  parse: (json: unknown) => T | null,
): Promise<StructuredResult<T>> {
  let tokensUsed: number | null = null;
  let outputTokens: number | null = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const result = await provider.complete(request);
    tokensUsed = add(tokensUsed, result.tokensUsed);
    outputTokens = add(outputTokens, result.outputTokens);
    const value = parseReply(result.reply, parse);
    if (value !== null) return { value, tokensUsed, outputTokens };
    console.warn(`[ai] ${provider.model} returned a reply of the wrong shape (attempt ${String(attempt)})`);
  }
  throw new StructuredFormatError(`${provider.name}: model ${provider.model} returned an unusable reply twice`);
}

/** Text that cannot close the element it is placed in. */
function inert(text: string, element: string): string {
  return text.replaceAll(new RegExp(String.raw`<\/?\s*${element}`, "gi"), (tag) => tag.replace("<", "‹"));
}

/**
 * The transcript as `[mm:ss] text` lines, cut after `budget` tokens with a
 * note saying so: tags and the extraction read the start of a transcript
 * longer than the model's context, and the summary for the rest.
 */
export function transcriptWithin(segments: TranscriptSegment[], budget: number): string {
  const lines = formatTranscriptForPrompt(segments).split("\n");
  const kept: string[] = [];
  let used = 0;
  for (const line of lines) {
    const cost = estimateTokens(line) + 1;
    if (used + cost > budget) {
      kept.push("[The rest of the transcript is left out: it is longer than the model can read at once.]");
      break;
    }
    kept.push(line);
    used += cost;
  }
  return kept.join("\n");
}

/** What tags and the extraction read about one video. */
export interface VideoText {
  title: string;
  /** The summary of the chapters-and-summary stage, when it ran. */
  summary: string | null;
  segments: TranscriptSegment[];
}

/** The user message of a tags or extraction call: title, summary and transcript, each in its own element. */
export function videoTextPrompt(video: VideoText, budget: number): string {
  return [
    `<title>${inert(video.title, "title")}</title>`,
    ...(video.summary ? ["<summary>", inert(video.summary, "summary"), "</summary>"] : []),
    "<transcript>",
    transcriptWithin(video.segments, budget),
    "</transcript>",
  ].join("\n");
}
