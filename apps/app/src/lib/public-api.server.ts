import type { App } from "@server/router";
import { treaty } from "@elysiajs/eden";

import { env } from "#app/env";

/**
 * Like `publicApi`, for server functions: it reaches the API at its internal address. Built on demand, so a
 * page that only imports a feature's barrel never reads the server's environment.
 */
export function serverPublicApi() {
  return treaty<App>(env.API_URL);
}
