import type { App } from "@server/router";
import { treaty } from "@elysiajs/eden";

import { env } from "#app/env";

/**
 * Typed client for the API's public routes (playback). It never sends
 * credentials: those routes answer with `Access-Control-Allow-Origin: *`,
 * which browsers refuse to combine with cookies.
 */
export const publicApi = treaty<App>(env.VITE_API_URL);
