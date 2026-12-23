import { useQuery } from "@tanstack/react-query";

import type { PlaybackInfo } from "#app/features/watch/api/playback.functions";
import { fetchTranscript } from "#app/features/watch/api/public-media";

const TABS = [
  { value: "transcript", label: "Transcript" },
  { value: "chapters", label: "Chapters" },
  { value: "summary", label: "Summary" },
] as const;

/**
 * What the panel beside the player holds: a tab for each of transcript, chapters and summary the video
 * has. The transcript is asked for from the browser; a video with captions has its tab while it loads.
 */
export function useWatchPanel(playback: PlaybackInfo, token: string | undefined) {
  const { playbackId, summary } = playback;
  const transcript = useQuery({
    queryKey: ["playback", playbackId, "transcript", token ?? null],
    queryFn: () => fetchTranscript(playbackId, token),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  if (transcript.isError) console.error("could not load the transcript", transcript.error);
  const captioned = (playback.captions ?? []).length > 0;
  const has = {
    transcript: (transcript.data?.segments.length ?? 0) > 0 || (captioned && transcript.data === undefined),
    chapters: (playback.chapters ?? []).length > 0,
    summary: Boolean(summary),
  };
  return { transcript, tabs: TABS.filter((tab) => has[tab.value]) };
}
