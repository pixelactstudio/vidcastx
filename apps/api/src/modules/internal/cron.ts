import { cron } from "@elysiajs/cron";
import { tryCatch } from "@server/utils/try-catch";
import Elysia from "elysia";

import { redis } from "@vidcastx/redis";

import { purgeExpiredTrash } from "../v1/videos/trash";
import { dispatchFairly } from "./dispatcher";

const TRASH_PURGE_LOCK = "trash-purge:lock";

/** Purge expired trash once, guarded by a Redis lock so only one API instance runs it. */
async function purgeTrashOnce(): Promise<void> {
  const acquired = await redis.set(TRASH_PURGE_LOCK, "locked", "EX", 600, "NX");
  if (!acquired) return;
  try {
    const purged = await purgeExpiredTrash(new Date());
    if (purged > 0) console.warn(`[Trash] Purged ${String(purged)} expired video(s)`);
  } finally {
    await redis.del(TRASH_PURGE_LOCK);
  }
}

export const dispatcherCronPlugin = new Elysia()
  .use(
    cron({
      name: "fairness-dispatcher",
      pattern: "*/5 * * * * *",
      async run() {
        const [, err] = await tryCatch(dispatchFairly());
        if (err) console.error("[CRON ERROR] Failed to execute dispatcher interval:", err);
      },
    }),
  )
  .use(
    cron({
      name: "trash-purge",
      pattern: "0 17 * * * *", // hourly, off the top of the hour
      async run() {
        const [, err] = await tryCatch(purgeTrashOnce());
        if (err) console.error("[CRON ERROR] Failed to purge expired trash:", err);
      },
    }),
  );
