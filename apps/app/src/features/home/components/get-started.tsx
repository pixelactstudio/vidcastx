import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CheckCircle, ChevronRight, Circle } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Progress } from "@vidcastx/ui/components/progress";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SetupStepId } from "#app/features/home/utils/checklist";
import { Section } from "#app/components/section";
import { apiKeysQueryOptions, webhooksQueryOptions } from "#app/features/developers";
import { setupSteps } from "#app/features/home/utils/checklist";
import { liveStreamsQueryOptions } from "#app/features/live-streams";
import { membersQueryOptions } from "#app/features/members";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { systemStatusQueryOptions } from "#app/features/settings";
import { useCreateActions } from "#app/features/shell";
import { ApiError } from "#app/lib/api-error";

const COPY = {
  system: {
    action: "Open system status",
    title: "Fix the server’s setup",
    description: "Something on this server needs attention.",
  },
  upload: {
    action: "Upload",
    title: "Upload your first video",
    description: "Drop a file or import one from a link.",
    // A phone has nothing to drop a file from.
    phoneDescription: "Choose a file or import one from a link.",
  },
  invite: { action: "Invite", title: "Invite a teammate", description: "Share the library with your team." },
  "api-key": { action: "Create key", title: "Create an API key", description: "Call the API from your own servers." },
  webhook: {
    action: "Add endpoint",
    title: "Add a webhook endpoint",
    description: "Hear the moment a video is ready.",
  },
  live: { action: "Create stream", title: "Create a live stream", description: "Go live from OBS or the browser." },
} as const satisfies Record<
  SetupStepId,
  { action: string; title: string; description: string; phoneDescription?: string }
>;

/** Where the steps that are pages lead. */
const STEP_LINKS = {
  system: "/settings/system",
  invite: "/members",
  "api-key": "/developers/api-keys",
  webhook: "/developers/webhooks/new",
} as const;

/** A button on a wide screen; on a phone the whole row does it and a chevron says so. */
const ROW_ACTION = cn(
  buttonVariants({ variant: "outline" }),
  "max-md:text-icon max-md:h-auto max-md:border-0 max-md:bg-transparent max-md:p-0 max-md:shadow-none max-md:after:absolute max-md:after:inset-0",
);

function StepAction({ id }: { id: SetupStepId }) {
  const actions = useCreateActions();
  const { action, title } = COPY[id];
  const content = (
    <>
      <span className="max-md:sr-only">{action}</span>
      <ChevronRight aria-hidden className="md:hidden" />
    </>
  );
  if (id === "upload" || id === "live") {
    return (
      <Button
        variant="outline"
        className={ROW_ACTION}
        aria-label={title}
        onClick={() => {
          if (id === "upload") actions.upload("file");
          else actions.newLiveStream();
        }}
      >
        {content}
      </Button>
    );
  }
  return (
    <Link to={STEP_LINKS[id]} aria-label={title} className={ROW_ACTION}>
      {content}
    </Link>
  );
}

/** The first things to set up, ticked off from what the organization already has. Shown before the first video. */
export function GetStarted() {
  const { id: orgId, role } = useActiveOrg();
  const canManage = useCanManage();
  const system = useQuery({ ...systemStatusQueryOptions(orgId), enabled: role === "owner", retry: false });
  const keys = useQuery({ ...apiKeysQueryOptions(orgId), enabled: canManage });
  const hooks = useQuery({ ...webhooksQueryOptions(orgId), enabled: canManage });
  const members = useQuery(membersQueryOptions(orgId));
  const live = useQuery({ ...liveStreamsQueryOptions(orgId), retry: false });
  // The API answers 404 while live streaming is off on this server.
  const liveOff = live.error instanceof ApiError && live.error.status === 404;
  const issues =
    role === "owner" && system.data ? system.data.issues.filter((issue) => issue.severity !== "info") : null;

  const steps = setupSteps({
    videos: 0,
    apiKeys: canManage ? (keys.data?.filter((key) => key.revokedAt === null).length ?? null) : null,
    webhooks: canManage ? (hooks.data?.length ?? null) : null,
    members: canManage ? (members.data?.length ?? null) : null,
    liveStreams: liveOff ? null : (live.data?.liveStreams.length ?? null),
    systemIssues: issues === null ? null : issues.length,
  });
  const done = steps.filter((step) => step.done).length;

  return (
    <Section
      title="Get started"
      className="gap-1"
      actions={
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground text-sm tabular-nums">
            {done} of {steps.length} done
          </span>
          <Progress
            value={(done / Math.max(steps.length, 1)) * 100}
            aria-label="Setup progress"
            className="w-40 max-md:hidden"
          />
        </div>
      }
    >
      <ol aria-label="Setup steps">
        {steps.map((step) => {
          const copy = COPY[step.id];
          const { title, description } = copy;
          const Mark = step.done ? CheckCircle : Circle;
          return (
            <li key={step.id} className="border-border relative flex items-center gap-3 border-b py-3 last:border-b-0">
              <Mark
                aria-label={step.done ? "Done" : "Not done"}
                role="img"
                className={cn("size-5 shrink-0", step.done ? "text-success" : "text-icon")}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="text-sm font-medium">{title}</p>
                <p className="text-muted-foreground text-sm">
                  {step.id === "system" ? (
                    (issues?.[0]?.message ?? description)
                  ) : "phoneDescription" in copy ? (
                    <>
                      <span className="max-md:hidden">{description}</span>
                      <span className="md:hidden">{copy.phoneDescription}</span>
                    </>
                  ) : (
                    description
                  )}
                </p>
              </div>
              {step.done ? null : <StepAction id={step.id} />}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
