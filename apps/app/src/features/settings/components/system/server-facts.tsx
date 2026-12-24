import type { ReactNode } from "react";

import type { SystemStatus } from "#app/features/settings/api/system-status";
import { Fact, FactList } from "#app/components/facts";
import { Section } from "#app/components/section";
import { uptimeText } from "#app/features/settings/utils/system-status";
import { formatBytes } from "#app/lib/format";

const LABEL_WIDTH = 184;

/** `Up` or `Down`, with what an instance administrator may know about the service on a second line. */
function Connection({ up, facts, latencyMs }: { up: boolean; facts: (string | null)[]; latencyMs: number | null }) {
  const more = [...facts, latencyMs === null ? null : `${String(latencyMs)} ms`].filter(Boolean).join(" · ");
  return (
    <>
      <span className={up ? undefined : "text-destructive font-medium"}>{up ? "Up" : "Down"}</span>
      {more ? <span className="text-muted-foreground block font-mono text-xs">{more}</span> : null}
    </>
  );
}

function connections({ checks, details }: SystemStatus): { name: string; value: ReactNode }[] {
  const postgres = details?.postgres;
  const redis = details?.redis;
  const storage = details?.storage;
  const list = [
    {
      name: "PostgreSQL",
      value: (
        <Connection
          up={checks.postgres === "up"}
          facts={[
            postgres?.version ?? null,
            postgres?.vectorVersion ? `pgvector ${postgres.vectorVersion}` : null,
            postgres?.host ?? null,
          ]}
          latencyMs={postgres?.latencyMs ?? null}
        />
      ),
    },
    {
      name: "Redis",
      value: (
        <Connection
          up={checks.redis === "up"}
          facts={[
            redis?.version ?? null,
            typeof redis?.usedMemoryBytes === "number" ? `${formatBytes(redis.usedMemoryBytes)} used` : null,
            redis?.host ?? null,
          ]}
          latencyMs={redis?.latencyMs ?? null}
        />
      ),
    },
    {
      name: "Object storage",
      value: (
        <Connection
          up={checks.storage === "up"}
          facts={[storage?.host ?? null, storage ? `bucket ${storage.bucket}` : null]}
          latencyMs={storage?.latencyMs ?? null}
        />
      ),
    },
  ];
  // The mail server is only listed, never probed.
  if (details?.smtpHost) {
    list.push({ name: "Mail server", value: <span className="font-mono text-xs">{details.smtpHost}</span> });
  }
  return list;
}

const set = (configured: boolean) => (configured ? "Configured" : "Not configured");
const on = (enabled: boolean) => (enabled ? "On" : "Off");

function optionalParts({ services }: SystemStatus): { name: string; value: string }[] {
  const { email, ai } = services;
  return [
    { name: "Email", value: email.delivering ? email.provider.toUpperCase() : "Log only" },
    { name: "Transcripts and captions", value: set(ai.transcription) },
    { name: "Chapters and summaries", value: set(ai.insights) },
    { name: "Semantic search", value: set(ai.embeddings) },
    { name: "Caption translation", value: set(ai.translation) },
    { name: "Live streaming", value: on(services.live.enabled) },
    { name: "Segment delivery", value: services.delivery === "cdn" ? "CDN" : "Presigned URLs" },
    { name: "Webhooks", value: on(services.webhooks) },
    { name: "MCP server", value: on(services.mcp) },
    { name: "Import from a URL", value: on(services.urlIngest) },
  ];
}

function release({ version, revision, details }: SystemStatus): { name: string; value: string }[] {
  return [
    { name: "Version", value: version },
    ...(revision ? [{ name: "Revision", value: revision.slice(0, 7) }] : []),
    ...(details ? [{ name: "Running", value: uptimeText(details.uptimeSeconds) }] : []),
  ];
}

function Facts({
  title,
  facts,
  labelWidth = LABEL_WIDTH,
}: {
  title: string;
  facts: { name: string; value: ReactNode }[];
  labelWidth?: number;
}) {
  return (
    <Section title={title} className="gap-2">
      <FactList labelWidth={labelWidth}>
        {facts.map((fact) => (
          <Fact key={fact.name} label={fact.name}>
            {fact.value}
          </Fact>
        ))}
      </FactList>
    </Section>
  );
}

/** The column beside the problems: what the server is connected to, what is switched on, and which release. */
export function ServerFacts({ status }: { status: SystemStatus }) {
  return (
    <>
      {/* Versions and addresses need the room the labels would take. */}
      <Facts title="Connections" facts={connections(status)} labelWidth={status.details ? 128 : LABEL_WIDTH} />
      <Facts title="Optional parts" facts={optionalParts(status)} />
      <Facts title="Release" facts={release(status)} />
    </>
  );
}
