import { Download01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { TranscriptList } from "#app/components/transcript-list";
import { transcriptFileName, transcriptText } from "#app/features/watch/utils/transcript-file";

interface PublicTranscriptProps {
  title: string;
  segments: readonly { start: number; text: string }[];
  currentTime: number;
  onSeek: (seconds: number) => void;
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
 * The transcript beside the public player (WEB-16): a text alternative to the audio, with lines that
 * seek and a plain-text download.
 */
export function PublicTranscript({ title, segments, currentTime, onSeek }: PublicTranscriptProps) {
  return (
    <section className="flex flex-col gap-2" aria-label="Transcript">
      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            download(title, segments);
          }}
        >
          <Download01 />
          Download
        </Button>
      </div>
      <TranscriptList segments={segments} currentTime={currentTime} onSeek={onSeek} />
    </section>
  );
}
