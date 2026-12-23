import { AlertCircle, AlertTriangle, ArrowUpRight, CheckCircle, InfoCircle } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SystemIssue, SystemStatus } from "#app/features/settings/api/system-status";
import { Section } from "#app/components/section";
import { env } from "#app/env";
import { issueText } from "#app/features/settings/utils/system-issues";
import { docsLink } from "#app/features/settings/utils/system-status";

const SEVERITY = {
  error: { icon: AlertCircle, label: "Error", className: "text-destructive" },
  warning: { icon: AlertTriangle, label: "Warning", className: "text-warning" },
  info: { icon: InfoCircle, label: "Note", className: "text-muted-foreground" },
} as const;

function IssueRow({ issue, queues }: { issue: SystemIssue; queues: SystemStatus["queues"] }) {
  const { icon: Icon, label, className } = SEVERITY[issue.severity];
  const { title, detail } = issueText(issue, queues);
  const href = docsLink(env.VITE_DOCS_URL, issue.docsPath);
  return (
    <li className="border-border flex flex-wrap items-start gap-x-3 gap-y-2 border-b py-3 md:flex-nowrap md:items-center">
      <Icon className={cn("mt-0.5 size-5 shrink-0 md:mt-0", className)} aria-label={label} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <p className="text-foreground font-medium">{title}</p>
        <p className="text-muted-foreground">{detail}</p>
        {href ? null : (
          <p className="text-muted-foreground">
            See <code className="bg-muted rounded-md px-1 py-0.5">{issue.docsPath}</code> in the docs.
          </p>
        )}
      </div>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "max-md:text-brand-secondary max-md:[&_svg]:text-brand-secondary max-md:basis-full max-md:justify-start max-md:border-0 max-md:bg-transparent max-md:pl-8 max-md:shadow-none",
          )}
        >
          How to fix it
          <ArrowUpRight />
        </a>
      ) : null}
    </li>
  );
}

/** What is wrong, worst first; or that nothing is. */
export function IssuesSection({ status }: { status: SystemStatus }) {
  const { issues, queues, services } = status;
  if (issues.length === 0) {
    return (
      <div className="border-border flex items-center gap-3 rounded-xl border p-4">
        <CheckCircle aria-hidden className="text-success size-5 shrink-0" />
        <div className="text-sm">
          <p className="text-foreground font-medium">Everything is working</p>
          <p className="text-muted-foreground">
            Nothing needs you. {services.live.enabled ? "Uploads, playback and live streams" : "Uploads and playback"}{" "}
            are fine.
          </p>
        </div>
      </div>
    );
  }
  return (
    <Section title="What needs you" count={issues.length} className="gap-1">
      <ul aria-label="Issues" className="flex flex-col">
        {issues.map((issue) => (
          <IssueRow key={issue.id} issue={issue} queues={queues} />
        ))}
      </ul>
    </Section>
  );
}
