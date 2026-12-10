import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Circle, CircleCheck } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Progress } from "@vidcastx/ui/components/progress";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SetupStepId } from "#app/features/home/utils/checklist";
import { apiKeysQueryOptions, webhooksQueryOptions } from "#app/features/developers";
import { setupSteps } from "#app/features/home/utils/checklist";
import { membersQueryOptions } from "#app/features/members";
import { useActiveOrg } from "#app/features/organizations";
import { systemStatusQueryOptions } from "#app/features/settings";
import { useCreateActions } from "#app/features/shell";

interface GettingStartedCardProps {
  /** How many videos there are; `null` until known. */
  videos: number | null;
  canManage: boolean;
  liveOff: boolean;
  /** How many live streams there are; `null` until known. */
  streams: number | null;
}

const COPY = {
  system: { title: "Fix the server's setup", description: "Something on this server needs attention." },
  upload: { title: "Upload your first video", description: "Drop a file or import one from a link." },
  "api-key": { title: "Create an API key", description: "Call the API from your own servers." },
  webhook: { title: "Add a webhook endpoint", description: "Hear the moment a video is ready." },
  invite: { title: "Invite a teammate", description: "Share the library with your team." },
  live: { title: "Create a live stream", description: "Go live from OBS or the browser." },
} as const satisfies Record<SetupStepId, { title: string; description: string }>;

/** Where the steps that are pages lead. */
const STEP_LINKS = {
  system: "/settings/system",
  "api-key": "/developers/api-keys",
  webhook: "/developers/webhooks",
  invite: "/members",
} as const;

const STEP_ACTION = "text-muted-foreground hover:text-foreground after:absolute after:inset-0";

function StepAction({ id }: { id: SetupStepId }): ReactNode {
  const actions = useCreateActions();
  const label = <ArrowRight className="size-3.5" />;
  if (id === "upload" || id === "live") {
    return (
      <button
        type="button"
        aria-label={COPY[id].title}
        className={STEP_ACTION}
        onClick={() => {
          if (id === "upload") actions.upload("file");
          else actions.newLiveStream();
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <Link to={STEP_LINKS[id]} aria-label={COPY[id].title} className={STEP_ACTION}>
      {label}
    </Link>
  );
}

/** The first things to set up, ticked off from what the organization already has; gone once all are done. */
export function GettingStartedCard({ videos, canManage, liveOff, streams }: GettingStartedCardProps) {
  const { id: orgId, role } = useActiveOrg();
  const system = useQuery({ ...systemStatusQueryOptions(orgId), enabled: role === "owner", retry: false });
  const keys = useQuery({ ...apiKeysQueryOptions(orgId), enabled: canManage });
  const hooks = useQuery({ ...webhooksQueryOptions(orgId), enabled: canManage });
  const members = useQuery(membersQueryOptions(orgId));

  const steps = setupSteps({
    videos,
    apiKeys: canManage ? (keys.data?.filter((key) => key.revokedAt === null).length ?? null) : null,
    webhooks: canManage ? (hooks.data?.length ?? null) : null,
    members: members.data?.length ?? null,
    liveStreams: liveOff ? null : streams,
    systemIssues:
      role === "owner" && system.data
        ? system.data.issues.filter((issue) => issue.severity !== "info").length
        : null,
  });
  const done = steps.filter((step) => step.done).length;
  if (steps.length === 0 || done === steps.length) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Get started</CardTitle>
        <CardDescription>
          {done} of {steps.length} done
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Progress value={(done / steps.length) * 100} aria-label="Setup progress" />
        <ol className="flex flex-col">
          {steps.map((step) => (
            <li key={step.id} className="hover:bg-muted/40 relative -mx-2 flex items-start gap-3 px-2 py-2">
              {step.done ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="Done" />
              ) : (
                <Circle className="text-muted-foreground/60 mt-0.5 size-4 shrink-0" aria-label="To do" />
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn("text-xs font-medium", step.done && "text-muted-foreground line-through")}>
                  {COPY[step.id].title}
                </span>
                <span className="text-muted-foreground text-[11px]">{COPY[step.id].description}</span>
              </span>
              {step.done ? null : <StepAction id={step.id} />}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
