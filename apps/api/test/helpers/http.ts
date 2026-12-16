import { app } from "@server/app";

const BASE = "http://localhost:4001/api/v1";

/** A request to the in-process app, for routes the typed client makes awkward (raw bodies, files). */
export async function call(
  method: string,
  path: string,
  options: { headers?: Record<string, string>; body?: unknown } = {},
): Promise<Response> {
  const headers: Record<string, string> = { ...options.headers };
  const init: RequestInit = { method, headers };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  return app.handle(new Request(`${BASE}${path}`, init));
}
