import type { CaptionTrack } from "@server/captions/store";
import { listCaptionTracks, saveCaptionTrack } from "@server/captions/store";
import { buildWebVttFromCues, parseWebVttCues } from "@server/captions/webvtt";
import { objectStorage } from "@server/lib/object-storage";

import type { TranslationCheckpoint } from "./translation";
import type { TranslationProvider } from "./types";
import { findTranscript } from "./transcript-store";
import { translateCues } from "./translation";

/** The tracks and transcript language a translation is planned from. */
interface TrackSet {
  tracks: Pick<CaptionTrack, "language" | "source">[];
  transcriptLanguage: string | null;
}

/**
 * The track translations start from: never a translated one (that would
 * compound errors), the one in the transcript's language first, else the
 * oldest. Null when the video has none.
 */
export function translationSource<T extends Pick<CaptionTrack, "language" | "source">>(
  tracks: T[],
  transcriptLanguage: string | null,
): T | null {
  const originals = tracks.filter((track) => track.source !== "translated");
  return originals.find((track) => track.language === transcriptLanguage) ?? originals[0] ?? null;
}

/**
 * Whether translating into `language` would change nothing: it is the
 * source's own language, or the video has captions uploaded in it, which a
 * machine never replaces.
 */
export function needsNoTranslation({ tracks, transcriptLanguage }: TrackSet, language: string): boolean {
  if (tracks.some((track) => track.language === language && track.source === "uploaded")) return true;
  return translationSource(tracks, transcriptLanguage)?.language === language;
}

/**
 * Translate the video's source track into `targetLanguage` and save it as a
 * `translated` track (which sends `video.captions.ready`). Every cue keeps
 * its timing line. A target that needs no translation is left alone.
 */
export async function translateCaptionTrack(
  video: { id: string; orgId: string },
  targetLanguage: string,
  provider: TranslationProvider,
  {
    batchSize,
    checkpoint,
    keywords,
  }: { batchSize?: number; checkpoint?: TranslationCheckpoint; keywords?: readonly string[] } = {},
): Promise<{ tokensUsed: number | null }> {
  const [tracks, transcript] = await Promise.all([listCaptionTracks(video.id), findTranscript(video.id)]);
  const transcriptLanguage = transcript?.language ?? null;
  if (needsNoTranslation({ tracks, transcriptLanguage }, targetLanguage)) {
    console.warn(`[ai] ${video.id} needs no ${targetLanguage} translation: it has that track already`);
    return { tokensUsed: null };
  }

  const source = translationSource(tracks, transcriptLanguage);
  if (!source) throw new Error("The video has no caption track to translate");
  const vtt = await objectStorage().readText(source.storageKey);
  if (vtt === null) throw new Error("The source caption file is missing from storage");
  const cues = parseWebVttCues(vtt);
  if (cues.length === 0) throw new Error("The source captions have no cues");

  const { texts, tokensUsed } = await translateCues(
    provider,
    { sourceLanguage: source.language, targetLanguage, texts: cues.map((cue) => cue.text), keywords },
    batchSize,
    checkpoint,
  );
  await saveCaptionTrack({
    orgId: video.orgId,
    videoId: video.id,
    language: targetLanguage,
    source: "translated",
    vtt: buildWebVttFromCues(cues.map((cue, index) => ({ timing: cue.timing, text: texts[index] ?? cue.text }))),
  });
  return { tokensUsed };
}
