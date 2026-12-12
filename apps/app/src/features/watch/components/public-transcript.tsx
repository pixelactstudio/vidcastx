import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";

import { TranscriptList } from "#app/components/transcript-list";
import { transcriptFileName, transcriptText } from "#app/features/watch/utils/transcript-file";
import { ApiError, unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";

interface PublicTranscriptProps {
  playbackId: string;
  token: string | undefined;
  title: string;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

/** The transcript, or null when the video has none (404). */
async function fetchTranscript(playbackId: string, token: string | undefined) {
  try {
    return unwrap(await publicApi.api.v1.playback({ playbackId }).transcript.get({ query: token ? { token } : {} }));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

function download(title: string, segments: readonly { start: number; text: string }[]) {
  const url = URL.createObjectURL(new Blob([transcriptText(title, segments)], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = transcriptFileName(title);
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * The transcript under the public player (WEB-16): a text alternative to the audio, with lines that seek
 * and a plain-text download. Hidden while loading and when the video has no transcript.
 */
export function PublicTranscript({ playbackId, token, title, currentTime, onSeek }: PublicTranscriptProps) {
  const transcript = useQuery({
    queryKey: ["playback", playbackId, "transcript", token ?? null],
    queryFn: () => fetchTranscript(playbackId, token),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  if (transcript.isError) console.error("could not load the transcript", transcript.error);
  const data = transcript.data;
  if (!data || data.segments.length === 0) return null;

  return (
    <section className="flex flex-col gap-2" aria-labelledby="transcript-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="transcript-heading" className="text-muted-foreground text-xs font-medium">
          Transcript
        </h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            download(title, data.segments);
          }}
        >
          <Download />
          Download
        </Button>
      </div>
      <TranscriptList segments={data.segments} currentTime={currentTime} onSeek={onSeek} />
    </section>
  );
}
