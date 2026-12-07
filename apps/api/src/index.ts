import { logger } from "@bogeychan/elysia-logger";
import { fromTypes, openapi } from "@elysiajs/openapi";
import { opentelemetry } from "@elysiajs/opentelemetry";
import { serverTiming } from "@elysiajs/server-timing";
import { Elysia } from "elysia";

import { registerWorkerShutdown } from "@vidcastx/queue/shutdown";

import { app } from "./app";
import { env } from "./env";
import { dispatcherCronPlugin } from "./modules/internal/cron";
import { openApiOptions } from "./openapi/document";
import { createWebhookWorker } from "./webhooks/worker";

const server = new Elysia({ name: "api-server" })
  .use(opentelemetry())
  .use(openapi({ ...openApiOptions(), references: fromTypes() }))
  .use(logger())
  .use(serverTiming()) // Auto-disabled in production
  .use(app)
  .use(dispatcherCronPlugin)
  .listen(env.PORT);

console.warn(`🦊 API server is running at ${server.server?.hostname}:${server.server?.port}`);

// Webhook deliveries run in-process; on SIGTERM in-flight POSTs (10s timeout) finish first.
const webhookWorker = createWebhookWorker();
registerWorkerShutdown(webhookWorker, { label: "webhooks", graceMs: 15_000 });
