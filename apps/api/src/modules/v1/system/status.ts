import type { DependencyStatus, HealthChecks } from "@server/modules/health/checks";
import type { QueueStatus, StatusQueue } from "@server/modules/health/status";
import { aiCapabilities, aiConfig } from "@server/ai/config";
import { emailSettings } from "@server/email/mailer";
import { env } from "@server/env";
import { features } from "@server/lib/features";
import { maintenance } from "@server/lib/maintenance";
import { runningVersion } from "@server/lib/version";
import { liveSettings } from "@server/live/settings";
import { defaultChecks, runAllChecks } from "@server/modules/health/checks";
import { queuesStatus, STATUS_QUEUES } from "@server/modules/health/status";

import { emailQueue } from "@vidcastx/queue";
import { QUEUES } from "@vidcastx/queue/types";

/** How bad an issue is: `error` stops something working, `warning` degrades it, `info` is a choice worth knowing. */
export type IssueSeverity = "error" | "warning" | "info";

/** Something the owner should look at, with the docs page that explains the fix. */
export interface SystemIssue {
  id: string;
  severity: IssueSeverity;
  message: string;
  /** Path of the docs page under the docs site, such as `/docs/self-hosting/email`. */
  docsPath: string;
}

export interface SystemFacts {
  checks: Record<keyof HealthChecks, DependencyStatus>;
  queues: Record<string, QueueStatus | null>;
  ai: ReturnType<typeof aiCapabilities>;
  emailProvider: string;
  liveEnabled: boolean;
  delivery: "presigned" | "cdn";
  maintenance: "off" | "read-only";
}

const DOCS = {
  install: "/docs/self-hosting/install",
  storage: "/docs/self-hosting/storage",
  email: "/docs/self-hosting/email",
  ai: "/docs/self-hosting/ai",
  live: "/docs/self-hosting/live",
  scaling: "/docs/self-hosting/scaling",
  troubleshooting: "/docs/self-hosting/troubleshooting",
  upgrading: "/docs/self-hosting/upgrading",
} as const;

const DEPENDENCIES = ["postgres", "redis", "storage"] as const satisfies readonly (keyof HealthChecks)[];

const DEPENDENCY_NAMES: Record<keyof HealthChecks, string> = {
  postgres: "PostgreSQL",
  redis: "Redis",
  storage: "Object storage",
};

function dependencyIssues(checks: SystemFacts["checks"]): SystemIssue[] {
  return DEPENDENCIES.filter((name) => checks[name] === "down")
    .map((name) => ({
      id: `${name}-down`,
      severity: "error" as const,
      message: `${DEPENDENCY_NAMES[name]} does not answer. Uploads and playback fail until it is back.`,
      docsPath: name === "storage" ? DOCS.storage : DOCS.troubleshooting,
    }));
}

function transcoderIssues(queue: QueueStatus | null | undefined): SystemIssue[] {
  if (!queue) return [];
  const issues: SystemIssue[] = [];
  if (queue.workers === 0) {
    issues.push({
      id: "transcoder-missing",
      severity: queue.waiting > 0 ? "error" : "warning",
      message:
        queue.waiting > 0
          ? `No transcoder is connected and ${String(queue.waiting)} video(s) wait. They stay queued until one starts.`
          : "No transcoder is connected. New uploads will wait in the queue until one starts.",
      docsPath: DOCS.scaling,
    });
  } else if (queue.waiting > queue.workers * 10) {
    issues.push({
      id: "transcoder-backlog",
      severity: "warning",
      message: `${String(queue.waiting)} videos wait for ${String(queue.workers)} transcoder(s). Add transcoders to clear the queue faster.`,
      docsPath: DOCS.scaling,
    });
  }
  return issues;
}

function failedJobIssues(queues: SystemFacts["queues"]): SystemIssue[] {
  return Object.entries(queues)
    .filter(([, queue]) => queue !== null && queue.failed > 0)
    .map(([name, queue]) => ({
      id: `${name}-failed`,
      severity: "warning" as const,
      message: `The ${name} queue holds ${String(queue?.failed ?? 0)} failed job(s). The API log says why.`,
      docsPath: DOCS.troubleshooting,
    }));
}

function configurationIssues(facts: SystemFacts): SystemIssue[] {
  const issues: SystemIssue[] = [];
  if (facts.maintenance === "read-only") {
    issues.push({
      id: "maintenance",
      severity: "warning",
      message: "The server is in read-only maintenance: every change is refused until MAINTENANCE_MODE is off.",
      docsPath: DOCS.upgrading,
    });
  }
  if (facts.emailProvider === "log") {
    issues.push({
      id: "email-off",
      severity: "warning",
      message: "Email is not configured. Invitations, password resets and notifications are only written to the log.",
      docsPath: DOCS.email,
    });
  }
  if (!facts.ai.transcription) {
    issues.push({
      id: "ai-off",
      severity: "info",
      message: "AI is not configured: no transcripts, captions, chapters, summaries or semantic search.",
      docsPath: DOCS.ai,
    });
  }
  if (facts.liveEnabled && facts.queues[QUEUES.LIVE]?.workers === 0) {
    issues.push({
      id: "live-worker-missing",
      severity: "error",
      message: "Live streaming is on but no live worker is connected. Streams cannot start.",
      docsPath: DOCS.live,
    });
  }
  return issues;
}

/** Everything that needs attention, worst first. Pure, so every rule is testable without a server. */
export function systemIssues(facts: SystemFacts): SystemIssue[] {
  const order: Record<IssueSeverity, number> = { error: 0, warning: 1, info: 2 };
  return [
    ...dependencyIssues(facts.checks),
    ...transcoderIssues(facts.queues[QUEUES.VIDEO_TRANSCODE]),
    ...failedJobIssues(facts.queues),
    ...configurationIssues(facts),
  ].toSorted((a, b) => order[a.severity] - order[b.severity]);
}

export interface SystemStatusSources {
  checks?: HealthChecks;
  queues?: readonly StatusQueue[];
}

/** The status page's data: dependencies, workers and queues, what is configured, and the issues. */
export async function systemStatus(sources: SystemStatusSources = {}) {
  const [checks, queues] = await Promise.all([
    runAllChecks(sources.checks ?? defaultChecks),
    queuesStatus(sources.queues ?? [...STATUS_QUEUES, emailQueue]),
  ]);
  const facts: SystemFacts = {
    checks,
    queues,
    ai: aiCapabilities(aiConfig()),
    emailProvider: emailSettings.transport.provider,
    liveEnabled: liveSettings.enabled,
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped
    delivery: env.PLAYBACK_DELIVERY ?? "presigned",
    maintenance: maintenance.mode,
  };
  return {
    version: runningVersion.version,
    revision: runningVersion.revision,
    maintenance: facts.maintenance,
    checks,
    queues,
    services: {
      ai: facts.ai,
      email: { provider: facts.emailProvider, delivering: facts.emailProvider !== "log" },
      live: { enabled: facts.liveEnabled },
      delivery: facts.delivery,
      webhooks: features.webhooks,
      mcp: features.mcp,
      urlIngest: features.urlIngest,
    },
    issues: systemIssues(facts),
    checkedAt: new Date(),
  };
}
