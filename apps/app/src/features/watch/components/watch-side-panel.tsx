import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";
import { Tabs, TabsContent } from "@vidcastx/ui/components/tabs";

import type { PlaybackInfo } from "#app/features/watch/api/playback.functions";
import { ChaptersList } from "#app/components/chapters-list";
import { PanelLines, PanelMessage, PanelSearch, PanelTabs } from "#app/components/panel";
import { StoryboardFrame } from "#app/components/storyboard-frame";
import { TranscriptList } from "#app/components/transcript-list";
import { fetchStoryboard, fetchTranscript } from "#app/features/watch/api/public-media";
import { transcriptFileName, transcriptText } from "#app/features/watch/utils/transcript-file";
import { activeIndexAt } from "#app/lib/timeline";

const TABS = [
  { value: "transcript", label: "Transcript" },
  { value: "chapters", label: "Chapters" },
  { value: "summary", label: "Summary" },
] as const;

type Segments = readonly { start: number; text: string }[];
type Transcript = UseQueryResult<Awaited<ReturnType<typeof fetchTranscript>>>;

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

function download(title: string, segments: Segments) {
  const url = URL.createObjectURL(new Blob([transcriptText(title, segments)], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = transcriptFileName(title);
  link.click();
  URL.revokeObjectURL(url);
}

interface ViewProps {
  playback: PlaybackInfo;
  token: string | undefined;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

/** The lines, or what stands in their place while they are not there. */
function TranscriptLines({
  playback,
  transcript,
  query,
  currentTime,
  onSeek,
}: Omit<ViewProps, "token"> & { transcript: Transcript; query: string }) {
  if (transcript.isPending) return <PanelLines twoLines className="px-6 py-4 md:px-6" />;
  if (transcript.isError || !transcript.data) {
    return (
      <PanelMessage title="The transcript could not be loaded" text="The server did not answer. The film still plays.">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void transcript.refetch();
          }}
        >
          Try again
        </Button>
      </PanelMessage>
    );
  }
  const { segments } = transcript.data;
  const found = segments.filter((segment) =>
    segment.text.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  ).length;
  const count = `${String(found)} ${found === 1 ? "line" : "lines"}`;
  return (
    <>
      <p aria-live="polite" className={query !== "" && found > 0 ? "text-muted-foreground px-6 pt-3" : "sr-only"}>
        {query === "" ? "" : count}
      </p>
      {found === 0 && query !== "" ? (
        <PanelMessage title={`No line has “${query}”`} text="Check the spelling, or try a shorter word." />
      ) : (
        <TranscriptList
          segments={segments}
          chapters={playback.chapters ?? []}
          query={query}
          follow
          neutral
          currentTime={currentTime}
          onSeek={onSeek}
          className="max-h-none min-h-0 flex-1 p-3"
        />
      )}
    </>
  );
}

function Chapters({ playback, token, currentTime, onSeek }: ViewProps) {
  const chapters = playback.chapters ?? [];
  const storyboard = useQuery({
    queryKey: ["playback", playback.playbackId, "storyboard", token ?? null],
    queryFn: () => fetchStoryboard(playback.playbackId, token),
    enabled: playback.storyboardUrl !== null,
    staleTime: 10 * 60_000,
    retry: false,
  });
  if (storyboard.isError) console.error("could not load the chapter pictures", storyboard.error);
  const frames = storyboard.data ?? [];
  return (
    <section aria-label="Chapters" className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
      <ChaptersList
        chapters={chapters}
        currentTime={currentTime}
        onSeek={onSeek}
        neutral
        thumbnail={
          frames.length > 0
            ? (seconds) => {
                const frame = frames[Math.max(0, activeIndexAt(frames, seconds))];
                return frame ? <StoryboardFrame frame={frame} className="size-full" /> : null;
              }
            : undefined
        }
      />
    </section>
  );
}

/** Beside the player, under the description on a phone: transcript, chapters and summary. */
export function WatchSidePanel({ panel, ...view }: ViewProps & { panel: ReturnType<typeof useWatchPanel> }) {
  const { transcript, tabs } = panel;
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const shown = tabs.find((tab) => tab.value === picked)?.value ?? tabs[0]?.value;
  const segments = transcript.data?.segments ?? [];
  const wanted = query.trim();

  return (
    <Tabs
      value={shown}
      className="min-h-0 flex-1 gap-0"
      onValueChange={(next) => {
        setPicked(String(next));
      }}
    >
      <div className="border-border flex flex-col gap-1 border-b px-3 pt-3 pb-1">
        <PanelTabs tabs={tabs} />
        {shown === "transcript" ? (
          <PanelSearch value={query} onChange={setQuery}>
            <Button
              variant="ghost"
              size="sm"
              className="pointer-coarse:h-11"
              disabled={segments.length === 0}
              onClick={() => {
                download(view.playback.title, segments);
              }}
            >
              Download
            </Button>
          </PanelSearch>
        ) : null}
      </div>
      <TabsContent value="transcript" className="flex min-h-0 flex-col">
        <TranscriptLines {...view} transcript={transcript} query={wanted} />
      </TabsContent>
      <TabsContent value="chapters" className="flex min-h-0 flex-col">
        <Chapters {...view} />
      </TabsContent>
      <TabsContent value="summary" className="min-h-0 overflow-y-auto p-4">
        <p className="text-secondary-foreground whitespace-pre-wrap">{view.playback.summary}</p>
      </TabsContent>
    </Tabs>
  );
}
