import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SearchLg } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Input } from "@vidcastx/ui/components/input";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoDetail, VideoInsights } from "#app/features/videos/types";
import { ChaptersList } from "#app/components/chapters-list";
import { StoryboardFrame } from "#app/components/storyboard-frame";
import { TranscriptList } from "#app/components/transcript-list";
import { useActiveOrg } from "#app/features/organizations";
import { transcriptQueryOptions } from "#app/features/videos/api/video-queries";
import { ChaptersEditor } from "#app/features/videos/components/chapters-editor";
import { SummaryEditor } from "#app/features/videos/components/summary-editor";
import { SummaryPanel } from "#app/features/videos/components/summary-panel";
import { useStoryboard } from "#app/features/videos/hooks/use-storyboard";
import { languageName } from "#app/features/videos/utils/ai-status";
import { activeIndexAt } from "#app/lib/timeline";

const PANEL_TABS = ["transcript", "chapters", "summary"] as const;
type PanelTab = (typeof PANEL_TABS)[number];

const PANEL_TAB_LABELS: Record<PanelTab, string> = {
  transcript: "Transcript",
  chapters: "Chapters",
  summary: "Summary",
};

/**
 * Where the panel stands: beside the player from 1280px (under the tabs below that, where it is the
 * Transcript tab). One with a list reaches the foot of the window and stays there; one with only a
 * message is as tall as the player.
 */
export function panelPlacement(listed: boolean): string {
  return cn(
    "md:border-border bg-background flex min-h-0 min-w-0 flex-col md:overflow-hidden md:rounded-xl md:border xl:col-start-2 xl:row-start-1",
    listed
      ? "max-xl:md:h-130 xl:sticky xl:top-22 xl:row-span-2 xl:h-[calc(100dvh-14.125rem)] xl:min-h-103.5 xl:self-start"
      : "max-xl:md:min-h-103.5",
  );
}

function Message({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center md:px-8">
      <div className="flex flex-col gap-1">
        <h2 className="text-foreground text-sm font-semibold">{title}</h2>
        <p className="text-muted-foreground text-sm">{text}</p>
      </div>
      {children}
    </div>
  );
}

function Lines() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-5 py-2 md:px-3">
      {["w-full", "w-4/5", "w-full", "w-3/4", "w-full", "w-2/3"].map((width, index) => (
        <div key={index} className="flex gap-3">
          <Skeleton className="h-3 w-9 shrink-0" />
          <Skeleton className={cn("h-3", width)} />
        </div>
      ))}
    </div>
  );
}

/** The button at the foot of a view that opens its editor. */
function EditButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="self-center" onClick={onClick}>
      {children}
    </Button>
  );
}

interface ViewProps {
  video: VideoDetail;
  insights: VideoInsights;
  canEdit: boolean;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

function transcriptOrigin(transcript: NonNullable<VideoInsights["transcript"]>): string {
  const spoken = `Transcribed from ${languageName(transcript.language)}`;
  return transcript.confidence === null ? spoken : `${spoken} · ${String(transcript.confidence)}% confidence`;
}

function TranscriptView({
  video,
  insights,
  currentTime,
  onSeek,
  query,
  onClearSearch,
}: ViewProps & { query: string; onClearSearch: () => void }) {
  const { id: orgId } = useActiveOrg();
  const available = insights.transcript !== null;
  const transcript = useQuery(transcriptQueryOptions(orgId, video.id, available));

  if (!available) {
    return insights.status === "disabled" ? (
      <Message
        title="No transcript"
        text="AI is not configured on this server. You can still upload captions in Captions and AI."
      />
    ) : (
      <Message title="No transcript yet" text="Run the AI in Captions and AI, or upload captions there." />
    );
  }
  if (transcript.isPending) return <Lines />;
  if (transcript.isError) {
    return (
      <Message title="The transcript could not be loaded" text="The server did not answer. The film still plays.">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void transcript.refetch();
          }}
        >
          Try again
        </Button>
      </Message>
    );
  }

  const wanted = query.trim();
  const found = transcript.data.segments.filter((segment) =>
    segment.text.toLocaleLowerCase().includes(wanted.toLocaleLowerCase()),
  ).length;
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {wanted === "" ? "" : `${String(found)} ${found === 1 ? "line" : "lines"} found`}
      </p>
      {found === 0 ? (
        <Message title={`No line has “${wanted}”`} text="Try another word.">
          <Button variant="outline" size="sm" onClick={onClearSearch}>
            Clear search
          </Button>
        </Message>
      ) : (
        <>
          <TranscriptList
            segments={transcript.data.segments}
            chapters={insights.chapters}
            query={wanted}
            follow
            currentTime={currentTime}
            onSeek={onSeek}
            className="max-h-none min-h-0 md:flex-1 md:p-3"
          />
          {insights.transcript ? (
            <p className="text-quaternary px-3 py-2 text-xs">{transcriptOrigin(insights.transcript)}</p>
          ) : null}
        </>
      )}
    </>
  );
}

function ChaptersView({ video, insights, canEdit, currentTime, onSeek }: ViewProps) {
  const [editing, setEditing] = useState(false);
  const frames = useStoryboard(video) ?? [];
  const { chapters } = insights;
  const edit = () => {
    setEditing(true);
  };

  if (editing) {
    return (
      <ChaptersEditor
        videoId={video.id}
        chapters={chapters}
        duration={video.duration}
        currentTime={currentTime}
        onDone={() => {
          setEditing(false);
        }}
      />
    );
  }
  if (chapters.length === 0) {
    return (
      <Message
        title="No chapters yet"
        text={
          insights.status === "disabled"
            ? "AI is not configured on this server."
            : "The AI writes them from the transcript."
        }
      >
        {canEdit ? <EditButton onClick={edit}>Add chapters</EditButton> : null}
      </Message>
    );
  }
  return (
    <div className="flex flex-col gap-2 md:p-3">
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
      {canEdit ? <EditButton onClick={edit}>Edit chapters</EditButton> : null}
    </div>
  );
}

function SummaryView({ video, insights, canEdit }: ViewProps) {
  const [editing, setEditing] = useState(false);
  const { summary, aiTags, extraction } = insights;
  const edit = () => {
    setEditing(true);
  };

  if (editing) {
    return (
      <SummaryEditor
        videoId={video.id}
        summary={summary}
        onDone={() => {
          setEditing(false);
        }}
      />
    );
  }
  if (!summary && aiTags.length === 0 && extraction === null) {
    return (
      <Message
        title="No summary yet"
        text={
          insights.status === "disabled"
            ? "AI is not configured on this server."
            : "The AI writes it from the transcript."
        }
      >
        {canEdit ? <EditButton onClick={edit}>Write a summary</EditButton> : null}
      </Message>
    );
  }
  return (
    <div className="flex flex-col gap-4 py-2 md:p-6 md:pt-4">
      <SummaryPanel summary={summary} aiTags={aiTags} extraction={extraction} />
      {canEdit ? <EditButton onClick={edit}>Edit summary</EditButton> : null}
    </div>
  );
}

interface SidePanelProps {
  video: VideoDetail;
  /** The AI outputs exist only for a ready video. */
  ready: boolean;
  insights: UseQueryResult<VideoInsights>;
  canEdit: boolean;
  currentTime: number;
  onSeek: (seconds: number) => void;
  /** Absent for people who cannot correct captions, and while there is no track. */
  onEditCaptions?: (() => void) | undefined;
  className?: string;
}

/** Transcript, chapters and summary beside the player. */
export function SidePanel({ ready, insights, onEditCaptions, className, ...view }: SidePanelProps) {
  const [tab, setTab] = useState<PanelTab>("transcript");
  const [query, setQuery] = useState("");
  const data = ready ? insights.data : undefined;
  const listed = Boolean(data && (data.transcript ?? data.summary ?? data.chapters[0]));
  const searchable = tab === "transcript" && Boolean(data?.transcript);

  const body = () => {
    if (!ready) {
      return view.video.takenDownAt ? (
        <Message title="Not shown" text="Chapters, summary and transcript come back when you reinstate the video." />
      ) : (
        <Message title="Not ready yet" text="Chapters, summary and transcript appear once the video is ready." />
      );
    }
    if (insights.isError) {
      return (
        <Message title="The transcript could not be loaded" text="The server did not answer. The film still plays.">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void insights.refetch();
            }}
          >
            Try again
          </Button>
        </Message>
      );
    }
    if (!insights.data) return <Lines />;
    const props = { ...view, insights: insights.data };
    if (tab === "chapters") return <ChaptersView {...props} />;
    if (tab === "summary") return <SummaryView {...props} />;
    return (
      <TranscriptView
        {...props}
        query={query}
        onClearSearch={() => {
          setQuery("");
        }}
      />
    );
  };

  return (
    <Tabs
      value={tab}
      className={cn(panelPlacement(listed), "gap-0", className)}
      onValueChange={(next) => {
        const chosen = PANEL_TABS.find((item) => item === next);
        if (chosen) setTab(chosen);
      }}
    >
      <div className={cn("md:border-border flex flex-col gap-3 md:border-b md:px-3 md:pt-3", !searchable && "md:pb-2")}>
        <TabsList
          aria-label="What the video says"
          className="bg-segment-track gap-0.5 rounded-lg p-0.5 shadow-none md:gap-1 md:rounded-none md:bg-transparent md:p-0"
        >
          {PANEL_TABS.map((item) => (
            <TabsTrigger
              key={item}
              value={item}
              className="data-active:bg-segment-thumb md:data-active:bg-accent h-8 items-center rounded-md border-0 px-3 max-md:flex-1 max-md:data-active:shadow-xs md:h-9 pointer-coarse:pt-0"
            >
              {PANEL_TAB_LABELS[item]}
            </TabsTrigger>
          ))}
        </TabsList>
        {searchable ? (
          <div className="flex items-center gap-2 md:pb-1">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search transcript</span>
              <SearchLg
                aria-hidden
                className="text-icon pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
              />
              <Input
                type="search"
                placeholder="Search transcript"
                value={query}
                className="pl-8.5 md:border-transparent md:bg-transparent md:shadow-none pointer-coarse:h-11"
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
            </label>
            {onEditCaptions ? (
              <Button
                variant="outline"
                size="sm"
                className="md:text-muted-foreground md:border-transparent md:bg-transparent md:shadow-none pointer-coarse:h-11"
                onClick={onEditCaptions}
              >
                Edit captions
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <TabsContent value={tab} className="flex min-h-0 flex-col pt-3 md:overflow-y-auto md:pt-0">
        {body()}
      </TabsContent>
    </Tabs>
  );
}
