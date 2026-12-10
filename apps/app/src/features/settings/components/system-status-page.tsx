import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Info, Lock, RefreshCw, TriangleAlert } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SystemIssue, SystemStatus } from "#app/features/settings/api/system-status";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { env } from "#app/env";
import { useActiveOrg } from "#app/features/organizations";
import { systemStatusQueryOptions } from "#app/features/settings/api/system-status";
import { docsLink, queueLabel } from "#app/features/settings/utils/system-status";

const SEVERITY = {
  error: { icon: CircleAlert, label: "Error", className: "text-destructive" },
  warning: { icon: TriangleAlert, label: "Warning", className: "text-amber-600 dark:text-amber-400" },
  info: { icon: Info, label: "Note", className: "text-muted-foreground" },
} as const;

function IssueRow({ issue }: { issue: SystemIssue }) {
  const { icon: Icon, label, className } = SEVERITY[issue.severity];
  const href = docsLink(env.VITE_DOCS_URL, issue.docsPath);
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon className={cn("mt-0.5 size-4 shrink-0", className)} aria-label={label} />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-xs">{issue.message}</p>
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="text-muted-foreground text-xs underline">
            How to fix it
          </a>
        ) : (
          <p className="text-muted-foreground text-xs">
            See <code className="bg-muted px-1 py-0.5">{issue.docsPath}</code> in the docs.
          </p>
        )}
      </div>
    </li>
  );
}

function IssuesCard({ issues }: { issues: SystemIssue[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Issues</CardTitle>
        <CardDescription>What needs attention on this server, worst first.</CardDescription>
      </CardHeader>
      <CardContent>
        {issues.length === 0 ? (
          <p className="flex items-center gap-2 text-xs">
            <CircleCheck className="size-4 text-emerald-600" />
            Everything is working.
          </p>
        ) : (
          <ul className="divide-y" aria-label="Issues">
            {issues.map((issue) => (
              <IssueRow key={issue.id} issue={issue} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function State({ on, yes = "Configured", no = "Not configured" }: { on: boolean; yes?: string; no?: string }) {
  return <Badge variant={on ? "secondary" : "outline"}>{on ? yes : no}</Badge>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function DependenciesCard({ status }: { status: SystemStatus }) {
  const names = { postgres: "PostgreSQL", redis: "Redis", storage: "Object storage" } as const;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Dependencies</CardTitle>
        <CardDescription>
          Release {status.version}
          {status.revision ? ` (${status.revision.slice(0, 7)})` : ""}
          {status.maintenance === "read-only" ? ", in read-only maintenance" : ""}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          {(["postgres", "redis", "storage"] as const).map((name) => (
            <Fact key={name} label={names[name]}>
              {status.checks[name] === "up" ? (
                <Badge variant="secondary">Up</Badge>
              ) : (
                <Badge variant="destructive">Down</Badge>
              )}
            </Fact>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function ServicesCard({ status }: { status: SystemStatus }) {
  const { services } = status;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Services</CardTitle>
        <CardDescription>The optional parts of the server and whether they are set up.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          <Fact label="Email">
            <Badge variant={services.email.delivering ? "secondary" : "outline"}>
              {services.email.delivering ? services.email.provider : "Log only"}
            </Badge>
          </Fact>
          <Fact label="AI transcripts and captions">
            <State on={services.ai.transcription} />
          </Fact>
          <Fact label="AI chapters and summaries">
            <State on={services.ai.insights} />
          </Fact>
          <Fact label="Semantic search">
            <State on={services.ai.embeddings} />
          </Fact>
          <Fact label="Caption translation">
            <State on={services.ai.translation} />
          </Fact>
          <Fact label="Live streaming">
            <State on={services.live.enabled} yes="On" no="Off" />
          </Fact>
          <Fact label="Segment delivery">
            <Badge variant="outline">{services.delivery === "cdn" ? "CDN" : "Presigned storage URLs"}</Badge>
          </Fact>
          <Fact label="Webhooks">
            <State on={services.webhooks} yes="On" no="Off" />
          </Fact>
          <Fact label="MCP server">
            <State on={services.mcp} yes="On" no="Off" />
          </Fact>
          <Fact label="Import from a URL">
            <State on={services.urlIngest} yes="On" no="Off" />
          </Fact>
        </dl>
      </CardContent>
    </Card>
  );
}

function QueuesCard({ queues }: { queues: SystemStatus["queues"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Workers and queues</CardTitle>
        <CardDescription>Jobs waiting and the workers connected to take them.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Queue</TableHead>
              <TableHead className="text-right">Workers</TableHead>
              <TableHead className="text-right">Waiting</TableHead>
              <TableHead className="text-right">Running</TableHead>
              <TableHead className="text-right">Failed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Object.entries(queues).map(([name, queue]) => (
              <TableRow key={name}>
                <TableCell>{queueLabel(name)}</TableCell>
                {queue ? (
                  <>
                    <TableCell className="text-right tabular-nums">{queue.workers}</TableCell>
                    <TableCell className="text-right tabular-nums">{queue.waiting + queue.delayed}</TableCell>
                    <TableCell className="text-right tabular-nums">{queue.active}</TableCell>
                    <TableCell className="text-right tabular-nums">{queue.failed}</TableCell>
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
      </CardContent>
    </Card>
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
        <Button
          variant="outline"
          disabled={status.isFetching}
          onClick={() => {
            void status.refetch();
          }}
        >
          <RefreshCw />
          Check again
        </Button>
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
      <IssuesCard issues={data.issues} />
      <div className="grid gap-6 lg:grid-cols-2">
        <DependenciesCard status={data} />
        <ServicesCard status={data} />
      </div>
      <QueuesCard queues={data.queues} />
      <p className="text-muted-foreground text-xs">
        Checked <LocalDate value={data.checkedAt} />.
      </p>
    </div>
  );
}

/** The instance's status page (WEB-32), for organization owners. */
export function SystemStatusPage() {
  const { role } = useActiveOrg();
  if (role !== "owner") {
    return (
      <EmptyState
        icon={Lock}
        title="Owners only"
        description="Only an owner of this organization can see how the server is doing."
      />
    );
  }
  return <SystemStatusContent />;
}
