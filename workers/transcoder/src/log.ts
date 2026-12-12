import { createLogger } from "@vidcastx/worker-kit/logger";

import { env } from "./env";

/** The transcoder's JSON-lines logger; jobs log through `logger.child({ jobId, videoId })`. */
export const logger = createLogger({ level: env.LOG_LEVEL, fields: { service: "transcoder" } });
