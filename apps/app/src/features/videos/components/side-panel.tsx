import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";
import { Tabs, TabsContent } from "@vidcastx/ui/components/tabs";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoDetail, VideoInsights } from "#app/features/videos/types";
import { ChaptersList } from "#app/components/chapters-list";
import { PanelLines, PanelMessage, PanelSearch, PanelTabs } from "#app/components/panel";
import { StoryboardFrame } from "#app/components/storyboard-frame";
import { TranscriptList } from "#app/components/transcript-list";
import { useActiveOrg } from "#app/features/organizations";
import { transcriptQueryOptions } from "#app/features/videos/api/video-queries";
import { ChaptersEditor } from "#app/features/videos/components/chapters-editor";
import { SummaryEditor } from "#app/features/videos/components/summary-editor";
import { SummaryPanel } from "#app/features/videos/components/summary-panel";
import { useStoryboard } from "#app/features/videos/hooks/use-storyboard";
import { languageName } from "#app/features/videos/utils/ai-status";
import { panelPlacement } from "#app/features/videos/utils/panel-placement";
import { activeIndexAt } from "#app/lib/timeline";

const PANEL_TABS = ["transcript", "chapters", "summary"] as const;
type PanelTab = (typeof PANEL_TABS)[number];

const PANEL_TAB_LABELS: Record<PanelTab, string> = {
  transcript: "Transcript",
  chapters: "Chapters",
  summary: "Summary",
};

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
      <PanelMessage
        title="No transcript"
        text="AI is not configured on this server. You can still upload captions in Captions and AI."
      />
    ) : (
      <PanelMessage title="No transcript yet" text="Run the AI in Captions and AI, or upload captions there." />
    );
  }
  if (transcript.isPending) return <PanelLines />;
  if (transcript.isError) {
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
        <PanelMessage title={`No line has “${wanted}”`} text="Try another word.">
          <Button variant="outline" size="sm" onClick={onClearSearch}>
            Clear search
          </Button>
        </PanelMessage>
      ) : (
        <TranscriptList
          segments={transcript.data.segments}
          chapters={insights.chapters}
          query={wanted}
          follow
          currentTime={currentTime}
          onSeek={onSeek}
          footer={insights.transcript ? transcriptOrigin(insights.transcript) : null}
          className="max-h-none min-h-0 md:flex-1 md:p-3"
        />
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
      <PanelMessage
        title="No chapters yet"
        text={
          insights.status === "disabled"
            ? "AI is not configured on this server."
            : "The AI writes them from the transcript."
        }
      >
        {canEdit ? <EditButton onClick={edit}>Add chapters</EditButton> : null}
      </PanelMessage>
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
      <PanelMessage
        title="No summary yet"
        text={
          insights.status === "disabled"
            ? "AI is not configured on this server."
            : "The AI writes it from the transcript."
        }
      >
        {canEdit ? <EditButton onClick={edit}>Write a summary</EditButton> : null}
      </PanelMessage>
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
        <PanelMessage
          title="Not shown"
          text="Chapters, summary and transcript come back when you reinstate the video."
        />
      ) : (
        <PanelMessage title="Not ready yet" text="Chapters, summary and transcript appear once the video is ready." />
      );
    }
    if (insights.isError) {
      return (
        <PanelMessage
          title="The transcript could not be loaded"
          text="The server did not answer. The film still plays."
        >
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void insights.refetch();
            }}
          >
            Try again
          </Button>
        </PanelMessage>
      );
    }
    if (!insights.data) return <PanelLines />;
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
      <div
        className={cn(
          "md:border-border flex flex-col gap-3 md:gap-1 md:border-b md:px-3 md:pt-3",
          !searchable && "md:pb-0.5",
        )}
      >
        <PanelTabs tabs={PANEL_TABS.map((value) => ({ value, label: PANEL_TAB_LABELS[value] }))} phoneSegments />
        {searchable ? (
          <div className="md:pb-1">
            <PanelSearch value={query} onChange={setQuery} phoneBoxed>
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
            </PanelSearch>
          </div>
        ) : null}
      </div>
      <TabsContent value={tab} className="flex min-h-0 flex-col pt-3 md:overflow-y-auto md:pt-0">
        {body()}
      </TabsContent>
    </Tabs>
  );
}
