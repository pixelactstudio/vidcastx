import type { App } from "@server/router";
import { treaty } from "@elysiajs/eden";

import { env } from "#app/env";

/** Typed client for the Vidcastx API; sends the session cookie. */
export const api = treaty<App>(env.VITE_API_URL, {
  fetch: { credentials: "include" },
});
