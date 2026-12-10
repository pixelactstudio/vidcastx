import { Sparkles } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import type { VideoInsights } from "#app/features/videos/types";
import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { useRerunAi } from "#app/features/videos/api/video-mutations";
import { aiRunCostLabel, aiStageLabel, aiStatusLabel, canRerunAi } from "#app/features/videos/utils/ai-status";

interface AiStatusCardProps {
  videoId: string;
  videoStatus: VideoStatus;
  insights: VideoInsights;
  /** Re-running replaces the outputs, so the API wants an owner or admin. */
  canManage: boolean;
}

export function AiStatusCard({ videoId, videoStatus, insights, canManage }: AiStatusCardProps) {
  const rerun = useRerunAi(videoId);
  const allowed = canRerunAi({ videoStatus, aiStatus: insights.status, canManage });
  const cost = aiRunCostLabel(insights.stages);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4" />
          AI processing
        </CardTitle>
        <CardDescription>{aiStatusLabel(insights.status)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {insights.stages.length > 0 ? (
          <ul className="flex flex-col gap-1.5 text-xs">
            {insights.stages.map((stage) => (
              <li key={`${stage.stage}:${stage.language ?? ""}`} className="flex items-center justify-between gap-2">
                <span>{aiStageLabel(stage)}</span>
                <Badge variant={stage.status === "failed" ? "destructive" : "outline"}>{stage.status}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
        {cost ? <p className="text-muted-foreground text-[11px]">{cost}</p> : null}
        {insights.status === "disabled" ? null : (
          <Button
            variant="outline"
            className="self-start"
            disabled={!allowed || rerun.isPending}
            onClick={() => {
              rerun.mutate();
            }}
          >
            {rerun.isPending ? "Queuing..." : "Re-run AI"}
          </Button>
        )}
        {!canManage && insights.status !== "disabled" ? (
          <p className="text-muted-foreground text-[11px]">Only owners and admins can re-run AI processing.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
