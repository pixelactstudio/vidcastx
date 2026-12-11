import type { Worker } from "@vidcastx/queue";
import { fromTypes, openapi } from "@elysiajs/openapi";
import { opentelemetry } from "@elysiajs/opentelemetry";
import { serverTiming } from "@elysiajs/server-timing";
import { Elysia } from "elysia";

import { registerWorkerShutdown } from "@vidcastx/queue/shutdown";

import { aiCapabilities, aiConfig } from "./ai/config";
import { createAiWorker } from "./ai/worker";
import { app } from "./app";
import { mailer } from "./email/mailer";
import { verifyEmailTransport } from "./email/verify";
import { createEmailWorker } from "./email/worker";
import { env } from "./env";
import { createIngestWorker } from "./ingest/worker";
import { checkConfig, reportConfigCheck } from "./lib/config-check";
import { createErrorReporter } from "./lib/error-reporting";
import { requestLogger, routeConsoleToLogger } from "./lib/request-logger";
import { API_ROLES, parseApiRoles } from "./lib/roles";
import { runningVersion } from "./lib/version";
import { healthController } from "./modules/health";
import { openApiOptions } from "./openapi/document";
import { createWebhookWorker } from "./webhooks/worker";

const roles = parseApiRoles(env.API_ROLES) ?? new Set(API_ROLES);
const logSettings = { level: env.LOG_LEVEL, format: env.LOG_FORMAT };

// Every console line (workers, crons, Better Auth) goes through the same logger as the request log, and
// errors with a stack reach ERROR_REPORTING_DSN when it is set.
routeConsoleToLogger({
  settings: logSettings,
  onError: createErrorReporter({
    dsn: env.ERROR_REPORTING_DSN,
    environment: env.NODE_ENV,
    release: runningVersion.version,
  }),
});

// Settings that contradict each other stop the API here, with one clear line each, instead of
// surfacing later as a sign-in loop or users who can never verify their address.
if (!reportConfigCheck(checkConfig(env))) {
  throw new Error("Invalid configuration: see the [config] lines above");
}

const server = new Elysia({ name: "api-server" });
// Traces only when a collector is set: without one the SDK would batch every span to localhost:4318, which
// inside the container goes nowhere.
if (env.OTEL_EXPORTER_OTLP_ENDPOINT ?? env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) {
  server.use(opentelemetry({ serviceName: env.OTEL_SERVICE_NAME }));
}
server
  .use(openapi({ ...openApiOptions(), references: fromTypes() }))
  .use(requestLogger({ settings: logSettings }))
  .use(serverTiming()); // Auto-disabled in production

// Without the http role only the probes answer, so an orchestrator can still check a worker process.
if (roles.has("http")) server.use(app);
else server.use(healthController);

// Importing the cron module starts its schedules, so it is loaded only by processes with the cron role.
if (roles.has("cron")) {
  const { dispatcherCronPlugin } = await import("./modules/internal/cron");
  server.use(dispatcherCronPlugin);
}

server.listen(env.PORT);

console.warn(
  `🦊 Vidcastx API ${runningVersion.version}${runningVersion.revision ? ` (${runningVersion.revision})` : ""} is running at ${server.server?.hostname}:${server.server?.port} (roles: ${[...roles].join(", ")})`,
);

// Webhook deliveries, uploads from a URL, emails (and AI runs, when configured) are processed in-process.
const workers: Pick<Worker, "close">[] = [];
if (roles.has("webhooks")) workers.push(createWebhookWorker());
if (roles.has("ingest")) workers.push(createIngestWorker());
if (roles.has("email")) workers.push(createEmailWorker());
void verifyEmailTransport(mailer());
const ai = aiCapabilities(aiConfig());
// An LLM alone can still translate uploaded caption tracks.
if (roles.has("ai") && env.AI_WORKER_ENABLED && (ai.transcription || ai.translation)) {
  workers.push(createAiWorker());
  console.warn("[ai] AI worker started");
}

// On SIGTERM every worker drains together: in-flight webhook POSTs (10s timeout), emails, source fetches and AI stages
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
