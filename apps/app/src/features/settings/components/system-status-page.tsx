import type { Icon } from "@vidcastx/ui/lib/icon";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  Database01,
  HardDrive,
  InfoCircle,
  Lock01,
  Mail01,
  RefreshCw01,
  Server01,
} from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SystemIssue, SystemStatus } from "#app/features/settings/api/system-status";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RelativeDate } from "#app/components/relative-date";
import { env } from "#app/env";
import { useActiveOrg } from "#app/features/organizations";
import { systemStatusQueryOptions } from "#app/features/settings/api/system-status";
import { SettingsSection } from "#app/features/settings/components/settings-section";
import { docsLink, queueLabel, uptimeText } from "#app/features/settings/utils/system-status";
import { formatBytes } from "#app/lib/format";

const SEVERITY = {
  error: { icon: AlertCircle, label: "Error", className: "text-destructive" },
  warning: { icon: AlertTriangle, label: "Warning", className: "text-warning" },
  info: { icon: InfoCircle, label: "Note", className: "text-muted-foreground" },
} as const;

function IssueRow({ issue }: { issue: SystemIssue }) {
  const { icon: Icon, label, className } = SEVERITY[issue.severity];
  const href = docsLink(env.VITE_DOCS_URL, issue.docsPath);
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon className={cn("mt-0.5 size-4 shrink-0", className)} aria-label={label} />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm">{issue.message}</p>
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="text-muted-foreground text-sm underline">
            How to fix it
          </a>
        ) : (
          <p className="text-muted-foreground text-sm">
            See <code className="bg-muted rounded-md px-1 py-0.5">{issue.docsPath}</code> in the docs.
          </p>
        )}
      </div>
    </li>
  );
}

function IssuesSection({ issues }: { issues: SystemIssue[] }) {
  return (
    <SettingsSection title="Issues" description="What needs attention on this server, worst first.">
      {issues.length === 0 ? (
        <p className="flex items-center gap-2 text-sm">
          <CheckCircle className="text-success size-4" />
          Everything is working.
        </p>
      ) : (
        <ul className="divide-y" aria-label="Issues">
          {issues.map((issue) => (
            <IssueRow key={issue.id} issue={issue} />
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}

interface Dependency {
  name: string;
  icon: Icon;
  /** Versions and addresses, for instance administrators. */
  facts: (string | null | undefined)[];
  latencyMs: number | null | undefined;
  up: boolean | null;
}

function dependenciesOf({ checks, details }: SystemStatus): Dependency[] {
  const postgres = details?.postgres;
  const redis = details?.redis;
  const storage = details?.storage;
  const list: Dependency[] = [
    {
      name: "PostgreSQL",
      icon: Database01,
      facts: [postgres?.version, postgres?.vectorVersion ? `pgvector ${postgres.vectorVersion}` : null, postgres?.host],
      latencyMs: postgres?.latencyMs,
      up: checks.postgres === "up",
    },
    {
      name: "Redis",
      icon: Server01,
      facts: [
        redis?.version,
        typeof redis?.usedMemoryBytes === "number" ? `${formatBytes(redis.usedMemoryBytes)} used` : null,
        redis?.host,
      ],
      latencyMs: redis?.latencyMs,
      up: checks.redis === "up",
    },
    {
      name: "Object storage",
      icon: HardDrive,
      facts: [storage?.host, storage ? `bucket ${storage.bucket}` : null],
      latencyMs: storage?.latencyMs,
      up: checks.storage === "up",
    },
  ];
  // The mail server is only listed, never probed, so it has no health badge.
  if (details?.smtpHost) {
    list.push({ name: "SMTP", icon: Mail01, facts: [details.smtpHost], latencyMs: null, up: null });
  }
  return list;
}

function DependenciesSection({ status }: { status: SystemStatus }) {
  return (
    <SettingsSection title="Dependencies" description="The services Vidcastx needs to run.">
      <ul aria-label="Dependencies" className="flex flex-col divide-y">
        {dependenciesOf(status).map(({ name, icon: Icon, facts, latencyMs, up }) => {
          const line = facts.filter(Boolean).join(" · ");
          return (
            <li key={name} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <span
                aria-hidden
                className="bg-background flex size-9 shrink-0 items-center justify-center rounded-lg border"
              >
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{name}</p>
                {line ? <p className="text-muted-foreground truncate font-mono text-xs">{line}</p> : null}
              </div>
              {latencyMs === null || latencyMs === undefined ? null : (
                <span className="text-muted-foreground font-mono text-xs">{latencyMs} ms</span>
              )}
              {up === null ? null : <Badge variant={up ? "success" : "destructive"}>{up ? "Healthy" : "Down"}</Badge>}
            </li>
          );
        })}
      </ul>
    </SettingsSection>
  );
}

interface Service {
  name: string;
  on: boolean;
  value: string;
}

function onOff(name: string, on: boolean): Service {
  return { name, on, value: on ? "On" : "Off" };
}

function servicesOf({ services }: SystemStatus): Service[] {
  return [
    onOff("AI transcripts and captions", services.ai.transcription),
    onOff("AI chapters and summaries", services.ai.insights),
    onOff("Caption translation", services.ai.translation),
    onOff("Semantic search", services.ai.embeddings),
    {
      name: "Email",
      on: services.email.delivering,
      value: services.email.delivering ? services.email.provider : "Log only",
    },
    onOff("Webhooks", services.webhooks),
    onOff("Import from a URL", services.urlIngest),
    onOff("Live streaming", services.live.enabled),
    { name: "Segment delivery", on: true, value: services.delivery === "cdn" ? "CDN" : "Presigned" },
    onOff("MCP server", services.mcp),
  ];
}

function ServicesSection({ status }: { status: SystemStatus }) {
  return (
    <SettingsSection title="Services" description="The optional parts of the server and whether they are set up.">
      <dl className="grid gap-2 sm:grid-cols-2">
        {servicesOf(status).map((service) => (
          <div key={service.name} className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm">
            <span
              aria-hidden
              className={cn("size-2 shrink-0 rounded-full", service.on ? "bg-status-ready" : "bg-input")}
            />
            <dt className="min-w-0 flex-1 font-medium">{service.name}</dt>
            <dd className="text-muted-foreground text-xs">{service.value}</dd>
          </div>
        ))}
      </dl>
    </SettingsSection>
  );
}

function QueuesSection({ status }: { status: SystemStatus }) {
  const hosts = status.details?.workers;
  return (
    <SettingsSection title="Workers and queues" description="Jobs waiting and the workers connected to take them.">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Queue</TableHead>
            <TableHead className="text-right">Waiting</TableHead>
            <TableHead className="text-right">Running</TableHead>
            <TableHead className="text-right">Failed</TableHead>
            <TableHead className="text-right">Workers</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Object.entries(status.queues).map(([name, queue]) => (
            <TableRow key={name}>
              <TableCell>{queueLabel(name)}</TableCell>
              {queue ? (
                <>
                  <TableCell className="text-right tabular-nums">{queue.waiting + queue.delayed}</TableCell>
                  <TableCell className="text-right tabular-nums">{queue.active}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", queue.failed > 0 && "text-destructive")}>
                    {queue.failed}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {queue.workers}
                    {hosts?.[name]?.length ? (
                      <span className="text-muted-foreground block font-mono text-xs">{hosts[name].join(", ")}</span>
                    ) : null}
                  </TableCell>
                </>
              ) : (
                <TableCell colSpan={4} className="text-muted-foreground text-right">
                  Could not be read
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SettingsSection>
  );
}

/** The release, how long it has run and when it was checked, beside the title. */
function Release({ status }: { status: SystemStatus }) {
  return (
    <div className="text-right text-sm">
      <p className="font-mono">
        Vidcastx v{status.version}
        {status.revision ? ` (${status.revision.slice(0, 7)})` : ""}
      </p>
      <p className="text-muted-foreground text-xs">
        {status.details ? `${uptimeText(status.details.uptimeSeconds)} · ` : ""}checked{" "}
        <RelativeDate value={status.checkedAt} />
        {status.maintenance === "read-only" ? " · read-only maintenance" : ""}
      </p>
    </div>
  );
}

function SystemStatusContent() {
  const { id: orgId } = useActiveOrg();
  const status = useQuery(systemStatusQueryOptions(orgId));

  const header = (
    <PageHeader
      title="System"
      description="How this server is doing: its dependencies, workers, queues and optional services."
      actions={
        <>
          {status.data ? <Release status={status.data} /> : null}
          <Button
            variant="outline"
            disabled={status.isFetching}
            onClick={() => {
              void status.refetch();
            }}
          >
            <RefreshCw01 />
            Check again
          </Button>
        </>
      }
    />
  );

  if (status.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (status.isError) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <ErrorState
          title="Could not check the server"
          error={status.error}
          onRetry={() => {
            void status.refetch();
          }}
        />
      </div>
    );
  }
  const data = status.data;
  return (
    <div className="flex flex-col gap-6">
      {header}
      <IssuesSection issues={data.issues} />
      <DependenciesSection status={data} />
      <QueuesSection status={data} />
      <ServicesSection status={data} />
    </div>
  );
}

/** The instance's status page (WEB-32), for organization owners. */
export function SystemStatusPage() {
  const { role } = useActiveOrg();
  if (role !== "owner") {
    return (
      <EmptyState
        icon={Lock01}
        title="Owners only"
        description="Only an owner of this organization can see how the server is doing."
      />
    );
  }
  return <SystemStatusContent />;
}
