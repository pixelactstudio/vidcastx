/**
 * API key scopes (API-03). A key holds `admin`, which is everything an API key can do, or a set of
 * `<resource>:<access>` scopes. `write` covers `read` of the same resource.
 *
 * Routes do not declare their scope: `scopeForRequest` derives it from the path and method, so a
 * new route is covered at once, and a path no resource claims needs `admin` (fail closed).
 */
export const API_KEY_RESOURCES = ["videos", "uploads", "playback", "live", "webhooks", "organization"] as const;
export type ApiKeyResource = (typeof API_KEY_RESOURCES)[number];

type Access = "read" | "write";

/** Every scope, written out so schemas can list them. Each `<resource>:<access>` pair appears once. */
export const API_KEY_SCOPES = [
  "admin",
  "videos:read",
  "videos:write",
  "uploads:read",
  "uploads:write",
  "playback:read",
  "playback:write",
  "live:read",
  "live:write",
  "webhooks:read",
  "webhooks:write",
  "organization:read",
  "organization:write",
] as const satisfies readonly ("admin" | `${ApiKeyResource}:${Access}`)[];

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/** What a key created without `scopes` gets, and what every key made before scopes existed has. */
export const FULL_ACCESS: readonly ApiKeyScope[] = ["admin"];

export function isApiKeyScope(value: string): value is ApiKeyScope {
  return (API_KEY_SCOPES as readonly string[]).includes(value);
}

/** The scopes of a stored key, dropping anything this release does not know. */
export function parseScopes(stored: readonly string[]): ApiKeyScope[] {
  return stored.filter((scope) => isApiKeyScope(scope));
}

/** Whether `granted` covers `needed`: `admin` covers everything, and `<resource>:write` its `read`. */
export function scopeCovers(granted: readonly ApiKeyScope[], needed: ApiKeyScope): boolean {
  if (granted.includes("admin") || granted.includes(needed)) return true;
  const [resource, access] = needed.split(":");
  return access === "read" && granted.some((scope) => scope === `${resource ?? ""}:write`);
}

/** The first path segment after `/v1/` each resource owns. */
const RESOURCE_BY_SEGMENT: Record<string, ApiKeyResource> = {
  videos: "videos",
  folders: "videos",
  search: "videos",
  ai: "videos",
  playlists: "videos",
  home: "videos",
  accessibility: "videos",
  reports: "videos",
  uploads: "uploads",
  "live-streams": "live",
  webhooks: "webhooks",
  organization: "organization",
  system: "organization",
};

/** Routes under `/v1/videos/:id/` that hand out playback rights rather than change the video. */
const PLAYBACK_SUBRESOURCES = new Set(["playback-token", "share-links"]);

/** Routes under `/v1/ai/` about the organization's AI spend and settings rather than its videos (AI-18). */
const ORGANIZATION_AI_SUBRESOURCES = new Set(["settings", "usage"]);

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The scope a request to `/api/v1/…` needs from an API key: its resource, `read` for GET and HEAD,
 * `write` for anything else. Paths no resource claims (signing keys, for instance) need `admin`.
 */
export function scopeForRequest(method: string, pathname: string): ApiKeyScope {
  const parts = pathname.split("/").filter(Boolean);
  const v1 = parts.indexOf("v1");
  if (v1 === -1) return "admin";
  const segment = parts[v1 + 1];
  const owner = segment === undefined ? undefined : RESOURCE_BY_SEGMENT[segment];
  if (owner === undefined) return "admin";
  const sub = parts[v1 + 3];
  const aiSub = segment === "ai" ? parts[v1 + 2] : undefined;
  let resource: ApiKeyResource = owner;
  if (owner === "videos" && sub !== undefined && PLAYBACK_SUBRESOURCES.has(sub)) resource = "playback";
  if (aiSub !== undefined && ORGANIZATION_AI_SUBRESOURCES.has(aiSub)) resource = "organization";
  const access: Access = READ_METHODS.has(method.toUpperCase()) ? "read" : "write";
  return `${resource}:${access}` as const;
}
