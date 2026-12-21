import { z } from "zod";

import { desc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { transcripts } from "@vidcastx/database/schema/transcript-schema";

import type { TranscriptSegment } from "./types";

const SegmentsSchema = z.array(z.object({ start: z.number(), end: z.number(), text: z.string() }));

/** Segments from a `transcript.segments` JSONB value; anything malformed reads as none. */
export function parseSegments(value: unknown): TranscriptSegment[] {
  const parsed = SegmentsSchema.safeParse(value);
  if (!parsed.success) {
    console.error("[ai] Stored transcript segments are malformed", parsed.error);
    return [];
  }
  return parsed.data;
}

export interface StoredTranscript {
  id: string;
  language: string;
  content: string;
  segments: TranscriptSegment[];
  durationProcessed: number | null;
  /** 0 to 100, when the speech-to-text model says how sure it was. */
  confidence: number | null;
}

/** The video's completed transcript, or null. */
export async function findTranscript(videoId: string): Promise<StoredTranscript | null> {
  const [row] = await db
    .select({
      id: transcripts.id,
      language: transcripts.language,
      content: transcripts.content,
      segments: transcripts.segments,
      status: transcripts.status,
      durationProcessed: transcripts.durationProcessed,
      confidence: transcripts.confidence,
    })
    .from(transcripts)
    .where(eq(transcripts.videoId, videoId))
    .orderBy(desc(transcripts.createdAt))
    .limit(1);
  if (row?.status !== "completed") return null;
  return { ...row, segments: parseSegments(row.segments) };
}
