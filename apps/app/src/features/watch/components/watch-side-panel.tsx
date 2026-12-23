import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Languages } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { PlaybackInfo } from "#app/features/watch/api/playback.functions";
import { ChaptersList } from "#app/components/chapters-list";
import { StoryboardFrame } from "#app/components/storyboard-frame";
import { fetchStoryboard, fetchTranscript } from "#app/features/watch/api/public-media";
import { PublicTranscript } from "#app/features/watch/components/public-transcript";
import { activeIndexAt } from "#app/lib/timeline";

interface WatchSidePanelProps {
  playback: PlaybackInfo;
  token: string | undefined;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

/** Beside the player: chapters, transcript and summary, each as a tab when the video has it. */
export function WatchSidePanel({ playback, token, currentTime, onSeek }: WatchSidePanelProps) {
  const { playbackId, summary } = playback;
  const chapters = playback.chapters ?? [];
  const captions = playback.captions ?? [];
  const transcript = useQuery({
    queryKey: ["playback", playbackId, "transcript", token ?? null],
    queryFn: () => fetchTranscript(playbackId, token),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  if (transcript.isError) console.error("could not load the transcript", transcript.error);
  const storyboard = useQuery({
    queryKey: ["playback", playbackId, "storyboard", token ?? null],
    queryFn: () => fetchStoryboard(playbackId, token),
    enabled: playback.storyboardUrl !== null && chapters.length > 0,
    staleTime: 10 * 60_000,
    retry: false,
  });
  if (storyboard.isError) console.error("could not load the chapter pictures", storyboard.error);
  const frames = storyboard.data ?? [];
  const segments = transcript.data?.segments ?? [];
  const tabs = [
    ...(chapters.length > 0 ? ["Chapters"] : []),
    ...(segments.length > 0 ? ["Transcript"] : []),
    ...(summary ? ["Summary"] : []),
  ];
  const [picked, setPicked] = useState<string | null>(null);
  const shown = picked !== null && tabs.includes(picked) ? picked : tabs[0];
  if (shown === undefined) return null;

  return (
    <aside className="bg-card flex w-full flex-col overflow-hidden rounded-xl border lg:w-100 lg:shrink-0">
      <Tabs
        value={shown}
        onValueChange={(next) => {
          setPicked(String(next));
        }}
      >
        <TabsList variant="line" className="mx-4 w-auto justify-start">
          {tabs.map((tab) => (
            <TabsTrigger key={tab} value={tab} className="flex-none">
              {tab}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="Chapters" className="max-h-[32rem] overflow-y-auto p-3">
          <section aria-label="Chapters">
            <ChaptersList
              chapters={chapters}
              currentTime={currentTime}
              onSeek={onSeek}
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
        </TabsContent>
        <TabsContent value="Transcript" className="p-3">
          <PublicTranscript title={playback.title} segments={segments} currentTime={currentTime} onSeek={onSeek} />
        </TabsContent>
        <TabsContent value="Summary" className="p-4">
          <p className="whitespace-pre-wrap">{summary}</p>
        </TabsContent>
      </Tabs>
      {captions.length > 0 ? (
        <p className="text-muted-foreground flex items-center gap-2 border-t px-4 py-3 text-sm">
          <Languages className="size-4 shrink-0" aria-hidden />
          Captions: {captions.map((track) => track.label).join(", ")}
        </p>
      ) : null}
    </aside>
  );
}
