import { logger } from "@bogeychan/elysia-logger";
import { fromTypes, openapi } from "@elysiajs/openapi";
import { opentelemetry } from "@elysiajs/opentelemetry";
import { serverTiming } from "@elysiajs/server-timing";
import { Elysia } from "elysia";

import { app } from "./app";
import { env } from "./env";
import { dispatcherCronPlugin } from "./modules/internal/cron";

const server = new Elysia({ name: "api-server" })
  .use(opentelemetry())
  .use(openapi({ references: fromTypes() }))
  .use(logger())
  .use(serverTiming()) // Auto-disabled in production
  .use(app)
  .use(dispatcherCronPlugin)
  .listen(env.PORT);

console.warn(`🦊 API server is running at ${server.server?.hostname}:${server.server?.port}`);
