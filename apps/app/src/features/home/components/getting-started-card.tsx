import type { LucideIcon } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, CloudUpload, KeyRound, Radio, ServerCog, UserRoundPlus, Webhook } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button, buttonVariants } from "@vidcastx/ui/components/button";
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
  system: {
    icon: ServerCog,
    action: "Review",
    title: "Fix the server's setup",
    description: "Something on this server needs attention.",
  },
  upload: {
    icon: CloudUpload,
    action: "Upload",
    title: "Upload your first video",
    description: "Drop a file or import one from a link.",
  },
  "api-key": {
    icon: KeyRound,
    action: "Create key",
    title: "Create an API key",
    description: "Call the API from your own servers.",
  },
  webhook: {
    icon: Webhook,
    action: "Add endpoint",
    title: "Add a webhook endpoint",
    description: "Hear the moment a video is ready.",
  },
  invite: {
    icon: UserRoundPlus,
    action: "Invite",
    title: "Invite a teammate",
    description: "Share the library with your team.",
  },
  live: {
    icon: Radio,
    action: "Create stream",
    title: "Create a live stream",
    description: "Go live from OBS or the browser.",
  },
} as const satisfies Record<SetupStepId, { icon: LucideIcon; action: string; title: string; description: string }>;

/** Where the steps that are pages lead. */
const STEP_LINKS = {
  system: "/settings/system",
  "api-key": "/developers/api-keys",
  webhook: "/developers/webhooks",
  invite: "/members",
} as const;

function StepAction({ id }: { id: SetupStepId }) {
  const actions = useCreateActions();
  const { action, title } = COPY[id];
  if (id === "upload" || id === "live") {
    return (
      <Button
        variant={id === "upload" ? "default" : "outline"}
        aria-label={title}
        onClick={() => {
          if (id === "upload") actions.upload("file");
          else actions.newLiveStream();
        }}
      >
        {action}
      </Button>
    );
  }
  return (
    <Link to={STEP_LINKS[id]} aria-label={title} className={buttonVariants({ variant: "outline" })}>
      {action}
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
      role === "owner" && system.data ? system.data.issues.filter((issue) => issue.severity !== "info").length : null,
  });
  const done = steps.filter((step) => step.done).length;
  if (steps.length === 0 || done === steps.length) return null;

  const percent = Math.round((done / steps.length) * 100);

  return (
    <Card className="pb-2">
      <CardHeader>
        <CardTitle>Get started</CardTitle>
        <CardDescription>
          {done} of {steps.length} done. This card goes away once you are set up.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Progress value={percent} aria-label="Setup progress" className="flex-1" />
          <span className="text-sm font-medium tabular-nums">{percent}%</span>
        </div>
        <ol className="divide-y border-t">
          {steps.map((step) => {
            const { icon: Icon, title, description } = COPY[step.id];
            return (
              <li key={step.id} className="flex items-center gap-4 py-3.5">
                {step.done ? (
                  <span className="bg-utility-green-50 text-utility-green-700 flex size-8 shrink-0 items-center justify-center rounded-full">
                    <Check aria-hidden className="size-4" />
                  </span>
                ) : (
                  <span className="text-secondary-foreground flex size-8 shrink-0 items-center justify-center rounded-md border shadow-xs">
                    <Icon aria-hidden className="size-4" />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("text-sm font-semibold", step.done && "text-muted-foreground line-through")}>
                    {title}
                  </span>
                  <span className="text-muted-foreground text-sm">{description}</span>
                </span>
                {step.done ? <Badge variant="success">Done</Badge> : <StepAction id={step.id} />}
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
