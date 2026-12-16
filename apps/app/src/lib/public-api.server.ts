import type { App } from "@server/router";
import { treaty } from "@elysiajs/eden";

import { env } from "#app/env";

/** Like `publicApi`, for server functions: it reaches the API at its internal address. */
export const serverPublicApi = treaty<App>(env.API_URL);
