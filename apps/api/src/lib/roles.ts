/** What one API process does. Several processes with different roles share one database and Redis. */
export const API_ROLES = ["http", "webhooks", "ingest", "email", "ai", "cron"] as const;
export type ApiRole = (typeof API_ROLES)[number];

function isApiRole(value: string): value is ApiRole {
  return API_ROLES.some((role) => role === value);
}

/**
 * API_ROLES: `all` (default), or a comma-separated subset of
 * - `http`: the API routes (without it only `/health` and `/ready` answer),
 * - `webhooks`: the webhook delivery worker,
 * - `ingest`: the upload-from-a-URL worker,
 * - `email`: the email delivery worker,
 * - `ai`: the AI worker (also needs AI_WORKER_ENABLED and a provider),
 * - `cron`: the scheduled jobs (dispatcher, reaper, trash purge, upload timeout, live).
 * Returns null when an entry is none of these.
 */
export function parseApiRoles(text: string | undefined): ReadonlySet<ApiRole> | null {
  const entries = (text ?? "all")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (entries.length === 0 || entries.includes("all")) return new Set(API_ROLES);
  const roles = new Set<ApiRole>();
  for (const entry of entries) {
    if (!isApiRole(entry)) return null;
    roles.add(entry);
  }
  return roles;
}
