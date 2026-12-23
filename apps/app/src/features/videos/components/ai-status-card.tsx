import { Link } from "@tanstack/react-router";
import { RefreshCw01, Stars01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { VideoInsights } from "#app/features/videos/types";
import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { EmptyState } from "#app/components/empty-state";
import { ProgressRing } from "#app/components/progress-ring";
import { useActiveOrg } from "#app/features/organizations";
import { useRerunAi } from "#app/features/videos/api/video-mutations";
import { aiRunCostLabel, aiStageLabel, aiStatusLabel, canRerunAi } from "#app/features/videos/utils/ai-status";

type StageStatus = VideoInsights["stages"][number]["status"];

function StageBadge({ status }: { status: StageStatus }) {
  if (status === "completed") return <Badge variant="success">Done</Badge>;
  if (status === "failed") return <Badge variant="destructive">Failed</Badge>;
  if (status === "pending") return <Badge variant="secondary">Queued</Badge>;
  return (
    <Badge variant="outline">
      <ProgressRing />
      Processing
    </Badge>
  );
}

interface AiStatusCardProps {
  videoId: string;
  videoStatus: VideoStatus;
  insights: VideoInsights;
  /** Re-running replaces the outputs, so the API wants an owner or admin. */
  canManage: boolean;
}

/** What the AI made of the video, stage by stage, and the way to run it again. */
export function AiStatusCard({ videoId, videoStatus, insights, canManage }: AiStatusCardProps) {
  const rerun = useRerunAi(videoId);
  const { instanceAdmin } = useActiveOrg();
  const allowed = canRerunAi({ videoStatus, aiStatus: insights.status, canManage });
  const cost = aiRunCostLabel(insights.stages);

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI processing</CardTitle>
        {insights.status === "disabled" ? null : (
          <CardDescription>{[aiStatusLabel(insights.status), cost].filter(Boolean).join(" ")}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {insights.status === "disabled" ? (
          <EmptyState
            bare
            icon={Stars01}
            title="AI is off on this server"
            description="Transcripts, captions, chapters and search need an AI provider. An instance admin can set one up."
          >
            {instanceAdmin ? (
              <Link to="/settings/system" className="text-brand-secondary text-sm font-semibold hover:underline">
                Open System settings
              </Link>
            ) : null}
          </EmptyState>
        ) : null}
        {insights.stages.length > 0 ? (
          <ul className="flex flex-col gap-2.5 text-sm">
            {insights.stages.map((stage) => (
              <li key={`${stage.stage}:${stage.language ?? ""}`} className="flex items-center justify-between gap-2">
                <span>{aiStageLabel(stage)}</span>
                <StageBadge status={stage.status} />
              </li>
            ))}
          </ul>
        ) : null}
        {insights.status === "disabled" ? null : canManage ? (
          <Button
            variant="outline"
            className="self-start"
            disabled={!allowed || rerun.isPending}
            onClick={() => {
              rerun.mutate();
            }}
          >
            {rerun.isPending ? <Spinner /> : <RefreshCw01 />}
            Re-run AI
          </Button>
        ) : (
          <p className="text-muted-foreground text-xs">Only owners and admins can re-run AI processing.</p>
        )}
      </CardContent>
    </Card>
  );
}
