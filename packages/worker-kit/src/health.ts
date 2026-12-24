import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";

/** What the health endpoint needs from the BullMQ worker. */
export interface HealthWorker {
  isRunning: () => boolean;
}

function workerIsRunning(worker: HealthWorker): boolean {
  try {
    return worker.isRunning();
  } catch (error) {
    console.error("[health] could not read the worker state", error);
    return false;
  }
}

function respond(res: ServerResponse, status: number, body: object | null, headers: Record<string, string> = {}): void {
  const payload = body ? JSON.stringify(body) : "";
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    ...headers,
  });
  res.end(payload);
}

/**
 * Serves the requests other than `/health` (the live worker's playlists and
 * segments). Resolves true once it has answered, false to leave a 404.
 */
export type ExtraRoutes = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;

function serveExtra(extraRoutes: ExtraRoutes | undefined, req: IncomingMessage, res: ServerResponse): void {
  if (!extraRoutes) {
    respond(res, 404, { error: "Not found" });
    return;
  }
  extraRoutes(req, res).then(
    (handled) => {
      if (!handled) respond(res, 404, { error: "Not found" });
    },
    (error: unknown) => {
      console.error("[health] %s %s failed", req.method ?? "GET", req.url ?? "/", error);
      if (res.headersSent) res.destroy();
      else respond(res, 500, { error: "Internal error" });
    },
  );
}

/**
 * Extra readiness checks (Redis answers, enough scratch space…), each true
 * when it passes. A check that throws or takes longer than
 * `READINESS_TIMEOUT_MS` counts as failed.
 */
export type ReadinessChecks = () => Promise<Record<string, boolean>>;

const READINESS_TIMEOUT_MS = 3000;

async function runChecks(checks: ReadinessChecks | undefined): Promise<Record<string, boolean>> {
  if (!checks) return {};
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<Record<string, boolean>>((resolve) => {
    timer = setTimeout(() => {
      resolve({ checks: false });
    }, READINESS_TIMEOUT_MS);
  });
  try {
    return await Promise.race([checks(), timeout]);
  } catch (error) {
    console.error("[health] readiness checks failed", error);
    return { checks: false };
  } finally {
    clearTimeout(timer);
  }
}

async function healthReport(worker: HealthWorker, checks: ReadinessChecks | undefined) {
  const running = workerIsRunning(worker);
  const results = running ? await runChecks(checks) : {};
  const healthy = running && Object.values(results).every(Boolean);
  const body = running
    ? { status: healthy ? "ok" : "unavailable", worker: "running", ...(checks ? { checks: results } : {}) }
    : { status: "unavailable", worker: "stopped" };
  return { healthy, body };
}

function handler(worker: HealthWorker, extraRoutes: ExtraRoutes | undefined, checks: ReadinessChecks | undefined) {
  return function handleHealthRequest(req: IncomingMessage, res: ServerResponse): void {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    if (pathname !== "/health") {
      serveExtra(extraRoutes, req, res);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      respond(res, 405, { error: "Method not allowed" }, { allow: "GET, HEAD" });
      return;
    }

    void healthReport(worker, checks).then(({ healthy, body }) => {
      if (req.method === "HEAD") {
        res.writeHead(healthy ? 200 : 503, { "cache-control": "no-store" });
        res.end();
        return;
      }
      respond(res, healthy ? 200 : 503, body);
    });
  };
}

/**
 * Starts the worker's health endpoint: `GET /health` answers 200 while the
 * BullMQ worker is running (and every readiness check passes) and 503 once
 * it has stopped, is closing or a check fails. Resolves when the server is
 * listening (pass port 0 for any free port). Any other path goes to
 * `extraRoutes`, or answers 404 without it.
 */
export function startHealthServer(
  worker: HealthWorker,
  port: number,
  extraRoutes?: ExtraRoutes,
  checks?: ReadinessChecks,
): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer(handler(worker, extraRoutes, checks));
    server.once("error", reject);
    server.listen(port, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}
