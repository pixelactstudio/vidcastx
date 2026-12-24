import { t } from "elysia";

import { EMAIL_PROVIDERS } from "@vidcastx/auth/email";

export const TestEmailResponse = t.Object({
  /** How mail leaves this instance (`log`: not configured, nothing is sent). */
  provider: t.UnionEnum([...EMAIL_PROVIDERS]),
  /** Whether the provider accepted the message. Always false in log mode. */
  delivered: t.Boolean(),
  /** The provider's ID for the message, to look it up in its logs. */
  messageId: t.Nullable(t.String()),
  /** The address the test went to: the caller's own. */
  to: t.String(),
});

export const ErrorResponse = t.Object({ error: t.String() });

const Dependency = t.UnionEnum(["up", "down"]);
const QueueCounts = t.Nullable(
  t.Object({
    waiting: t.Integer(),
    active: t.Integer(),
    delayed: t.Integer(),
    failed: t.Integer(),
    workers: t.Integer({ description: "Workers connected to the queue right now." }),
  }),
);

const Latency = t.Nullable(t.Integer({ description: "Milliseconds; null when it did not answer." }));
const Text = t.Nullable(t.String());

export const SystemStatusResponse = t.Object({
  version: t.String({ description: "The release this API runs (`dev` outside an image)." }),
  revision: t.Nullable(t.String()),
  maintenance: t.UnionEnum(["off", "read-only"]),
  checks: t.Object({ postgres: Dependency, redis: Dependency, storage: Dependency }),
  queues: t.Record(t.String(), QueueCounts, {
    description: "Each job queue's counts by name (`video-transcode`, `video-ai`, …); null when Redis did not answer.",
  }),
  services: t.Object({
    ai: t.Object({
      transcription: t.Boolean(),
      insights: t.Boolean(),
      embeddings: t.Boolean(),
      translation: t.Boolean(),
      autoTranslation: t.Boolean(),
    }),
    email: t.Object({ provider: t.String(), delivering: t.Boolean() }),
    live: t.Object({ enabled: t.Boolean() }),
    delivery: t.UnionEnum(["presigned", "cdn"]),
    webhooks: t.Boolean(),
    mcp: t.Boolean(),
    urlIngest: t.Boolean(),
  }),
  issues: t.Array(
    t.Object({
      id: t.String(),
      severity: t.UnionEnum(["error", "warning", "info"]),
      message: t.String(),
      docsPath: t.String({ description: "The docs page that explains the fix, relative to the docs site." }),
    }),
  ),
  checkedAt: t.Date(),
  details: t.Nullable(
    t.Object(
      {
        uptimeSeconds: t.Integer({ description: "How long this API process has run." }),
        postgres: t.Object({ latencyMs: Latency, version: Text, vectorVersion: Text, host: Text }),
        redis: t.Object({ latencyMs: Latency, version: Text, usedMemoryBytes: t.Nullable(t.Integer()), host: Text }),
        storage: t.Object({ latencyMs: Latency, host: Text, bucket: t.String() }),
        smtpHost: Text,
        workers: t.Record(t.String(), t.Array(t.String()), {
          description: "The addresses each queue's workers connect from.",
        }),
      },
      { description: "Only for instance administrators; null for other owners." },
    ),
  ),
});
