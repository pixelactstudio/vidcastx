import type { Worker } from "@vidcastx/queue";
import { fromTypes, openapi } from "@elysiajs/openapi";
import { opentelemetry } from "@elysiajs/opentelemetry";
import { serverTiming } from "@elysiajs/server-timing";
import { Elysia } from "elysia";

import { registerWorkerShutdown } from "@vidcastx/queue/shutdown";

import { aiCapabilities, aiConfig } from "./ai/config";
import { createAiWorker } from "./ai/worker";
import { app } from "./app";
import { env } from "./env";
import { createIngestWorker } from "./ingest/worker";
import { requestLogger } from "./lib/request-logger";
import { dispatcherCronPlugin } from "./modules/internal/cron";
import { openApiOptions } from "./openapi/document";
import { createWebhookWorker } from "./webhooks/worker";

const server = new Elysia({ name: "api-server" })
  .use(opentelemetry())
  .use(openapi({ ...openApiOptions(), references: fromTypes() }))
  .use(requestLogger())
  .use(serverTiming()) // Auto-disabled in production
  .use(app)
  .use(dispatcherCronPlugin)
  .listen(env.PORT);

console.warn(`🦊 API server is running at ${server.server?.hostname}:${server.server?.port}`);

// Webhook deliveries, uploads from a URL (and AI runs, when configured) are processed in-process.
const workers: Pick<Worker, "close">[] = [createWebhookWorker(), createIngestWorker()];
const ai = aiCapabilities(aiConfig());
// An LLM alone can still translate uploaded caption tracks.
if (env.AI_WORKER_ENABLED && (ai.transcription || ai.translation)) {
  workers.push(createAiWorker());
  console.warn("[ai] AI worker started");
}

// On SIGTERM every worker drains together: in-flight webhook POSTs (10s timeout), source fetches and AI stages
// finish first; a fetch still running after the grace period is abandoned and its video stays a draft.
registerWorkerShutdown(
  {
    name: "api-workers",
    async close(force) {
      await Promise.all(workers.map(async (worker) => worker.close(force)));
    },
  },
  { label: "workers", graceMs: 60_000 },
);
