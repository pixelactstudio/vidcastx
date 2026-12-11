import type { InsightsInput, InsightsProvider, TranscriptSegment, VideoInsights } from "./types";
import { clampChapters, formatTranscriptForPrompt } from "./insights";

/** A rough token count: about four characters per token across common languages and tokenizers. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Consecutive runs of segments whose prompt lines stay within `budget`
 * tokens each. A single segment longer than the budget gets a part of its own.
 */
export function splitByTokens(segments: TranscriptSegment[], budget: number): TranscriptSegment[][] {
  const parts: TranscriptSegment[][] = [];
  let current: TranscriptSegment[] = [];
  let used = 0;
  for (const segment of segments) {
    const cost = estimateTokens(formatTranscriptForPrompt([segment])) + 1;
    if (current.length > 0 && used + cost > budget) {
      parts.push(current);
      current = [];
      used = 0;
    }
    current.push(segment);
    used += cost;
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

function dedupe(items: string[]): string[] {
  return [...new Set(items)];
}

/**
 * Chapters and summary for a transcript of any length. One call when the
 * transcript fits `contextTokens`; otherwise map and reduce: every part of
 * the transcript gets its own chapters and summary (map), then the part
 * summaries, placed at each part's start time, are summarised as one short
 * transcript (reduce). Chapters come from the parts, the summary from the
 * reduce step, so no call is ever larger than the model's context.
 */
export async function generateInsights(
  provider: InsightsProvider,
  input: InsightsInput,
  contextTokens: number,
): Promise<{ insights: VideoInsights; tokensUsed: number | null; outputTokens: number | null }> {
  if (estimateTokens(formatTranscriptForPrompt(input.segments)) <= contextTokens) {
    const single = await provider.generate(input);
    return { ...single, outputTokens: single.outputTokens ?? null };
  }

  const parts = splitByTokens(input.segments, contextTokens);
  let tokensUsed: number | null = null;
  let outputTokens: number | null = null;
  const add = (result: { tokensUsed: number | null; outputTokens?: number | null }) => {
    if (result.tokensUsed !== null) tokensUsed = (tokensUsed ?? 0) + result.tokensUsed;
    if (result.outputTokens !== undefined && result.outputTokens !== null) {
      outputTokens = (outputTokens ?? 0) + result.outputTokens;
    }
  };

  const mapped: { start: number; insights: VideoInsights }[] = [];
  for (const segments of parts) {
    const result = await provider.generate({ ...input, segments });
    add(result);
    mapped.push({ start: segments[0]?.start ?? 0, insights: result.insights });
  }

  const reduced = await provider.generate({
    ...input,
    segments: mapped.map(({ start, insights }, index) => ({
      start,
      end: mapped[index + 1]?.start ?? input.durationSeconds,
      text: insights.summary,
    })),
  });
  add(reduced);

  return {
    insights: {
      shortSummary: reduced.insights.shortSummary,
      summary: reduced.insights.summary,
      keyPoints: dedupe([...reduced.insights.keyPoints, ...mapped.flatMap((m) => m.insights.keyPoints)]).slice(0, 12),
      topics: dedupe([...reduced.insights.topics, ...mapped.flatMap((m) => m.insights.topics)]).slice(0, 12),
      chapters: clampChapters(
        mapped.flatMap((m) => m.insights.chapters),
        input.durationSeconds,
      ),
    },
    tokensUsed,
    outputTokens,
  };
}
