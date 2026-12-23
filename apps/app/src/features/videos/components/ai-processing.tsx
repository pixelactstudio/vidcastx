import type { ReactNode } from "react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle, CheckCircle, ChevronDown, Clock, Loading01, RefreshCw01, Stars01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoInsights } from "#app/features/videos/types";
import { Section } from "#app/components/section";
import { useActiveOrg } from "#app/features/organizations";
import { useRerunAi } from "#app/features/videos/api/video-mutations";
import { aiRunCostLabel, aiStageLabel, aiStatusLabel, canRerunAi } from "#app/features/videos/utils/ai-status";

type Stage = VideoInsights["stages"][number];

const STEP_STATES = {
  completed: { icon: CheckCircle, tone: "text-success", word: "Done" },
  processing: { icon: Loading01, tone: "text-icon motion-safe:animate-spin", word: "Working" },
  pending: { icon: Clock, tone: "text-icon", word: "Waiting" },
  failed: { icon: AlertCircle, tone: "text-destructive", word: "Failed" },
} as const satisfies Record<Stage["status"], { icon: typeof Clock; tone: string; word: string }>;

/** Past this many, only what is not done yet is listed until the rest is asked for. */
const MANY_STAGES = 10;

function Step({ stage }: { stage: Stage }) {
  const { icon: Icon, tone, word } = STEP_STATES[stage.status];
  return (
    <li className="flex break-inside-avoid items-center gap-2 py-1.5 text-sm">
      <Icon aria-hidden className={cn("size-4 shrink-0", tone)} />
      <span className="text-foreground min-w-0 flex-1">{aiStageLabel(stage)}</span>
      {/* A tick says done; the other states are words too. */}
      <span
        className={cn(
          "shrink-0",
          stage.status === "completed" && "sr-only",
          stage.status === "failed" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {word}
      </span>
    </li>
  );
}

function Steps({ stages }: { stages: Stage[] }) {
  const [all, setAll] = useState(false);
  const short = !all && stages.length > MANY_STAGES;
  const open = stages.filter((stage) => stage.status !== "completed");
  return (
    <>
      <ul aria-label="Steps" className="md:columns-2 md:gap-10">
        {(short ? open : stages).map((stage) => (
          <Step key={`${stage.stage}:${stage.language ?? ""}`} stage={stage} />
        ))}
      </ul>
      {short ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-sm">{stages.length - open.length} other steps are done.</p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setAll(true);
            }}
          >
            Show all {stages.length} steps
            <ChevronDown />
          </Button>
        </div>
      ) : null}
    </>
  );
}

interface AiProcessingProps {
  videoId: string;
  insights: VideoInsights;
  /** Re-running replaces the outputs, so the API wants an owner or admin. */
  canManage: boolean;
}

/** What the AI made of the video, step by step, and the way to run it again. */
export function AiProcessing({ videoId, insights, canManage }: AiProcessingProps) {
  const rerun = useRerunAi(videoId);
  const { instanceAdmin } = useActiveOrg();
  const off = insights.status === "disabled";
  const allowed = canRerunAi({ videoStatus: "ready", aiStatus: insights.status, canManage });
  // A run still going has no total yet.
  const cost = insights.status === "processing" ? null : aiRunCostLabel(insights.stages);

  let action: ReactNode = null;
  if (canManage && !off) {
    const never = insights.status === "none";
    action = (
      <Button
        variant="outline"
        disabled={!allowed || rerun.isPending}
        onClick={() => {
          rerun.mutate();
        }}
      >
        {rerun.isPending ? <Spinner /> : never ? <Stars01 /> : <RefreshCw01 />}
        {never ? "Run AI" : "Re-run AI"}
      </Button>
    );
  }

  return (
    <Section
      title="AI processing"
      description={[aiStatusLabel(insights.status), cost].filter(Boolean).join(" ")}
      actions={action}
    >
      {off && instanceAdmin ? (
        <Link to="/settings/system" className="text-brand-secondary w-fit text-sm font-semibold hover:underline">
          Open System settings
        </Link>
      ) : null}
      {insights.stages.length > 0 ? <Steps stages={insights.stages} /> : null}
    </Section>
  );
}
