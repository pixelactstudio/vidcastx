import type { ApiKeyItem } from "#app/features/developers/api/api-key-queries";

/** A scope the API accepts on a key, as the API's own types name them. */
export type ApiKeyScope = ApiKeyItem["scopes"][number];

/** What the key dialog submits: a new key's settings, or the changes to an existing one (no expiry). */
export interface ApiKeyInput {
  name: string;
  scopes: ApiKeyScope[];
  expiresAt?: string;
}

/** What a key may do with one resource. */
export type AccessLevel = "none" | "read" | "write";

/** The resources a scope names, in the order the dialog lists them. */
export const API_KEY_RESOURCES = [
  { id: "videos", label: "Videos", description: "Videos, folders, search, captions and AI" },
  { id: "uploads", label: "Uploads", description: "Direct uploads" },
  { id: "playback", label: "Playback", description: "Playback tokens and share links" },
  { id: "live", label: "Live streams", description: "Live streams and simulcast" },
  { id: "webhooks", label: "Webhooks", description: "Webhook endpoints and deliveries" },
  { id: "organization", label: "Organization", description: "Organization settings" },
] as const;

export type ApiKeyResource = (typeof API_KEY_RESOURCES)[number]["id"];

export type ResourceAccess = Record<ApiKeyResource, AccessLevel>;

export const ACCESS_LEVELS: readonly { value: AccessLevel; label: string }[] = [
  { value: "none", label: "None" },
  { value: "read", label: "Read" },
  { value: "write", label: "Read & write" },
];

/** No access to anything: the starting point of a restricted key. */
export function noAccess(): ResourceAccess {
  return { videos: "none", uploads: "none", playback: "none", live: "none", webhooks: "none", organization: "none" };
}

/** The scopes to send for a key: `admin` for full access, else one scope per resource it may use. */
export function scopesFromAccess(fullAccess: boolean, access: ResourceAccess): ApiKeyScope[] {
  if (fullAccess) return ["admin"];
  const scopes: ApiKeyScope[] = [];
  for (const { id } of API_KEY_RESOURCES) {
    const level = access[id];
    if (level !== "none") scopes.push(`${id}:${level}`);
  }
  return scopes;
}

/** The dialog's state for a key's scopes. */
export function accessFromScopes(scopes: readonly ApiKeyScope[]): { fullAccess: boolean; access: ResourceAccess } {
  const access = noAccess();
  if (scopes.includes("admin")) return { fullAccess: true, access };
  for (const { id } of API_KEY_RESOURCES) {
    if (scopes.includes(`${id}:write`)) access[id] = "write";
    else if (scopes.includes(`${id}:read`)) access[id] = "read";
  }
  return { fullAccess: false, access };
}

/** One line per resource a key may use: "Videos: read", "Playback: read & write"; or "Full access". */
function scopeParts(scopes: readonly ApiKeyScope[]): string[] {
  const { fullAccess, access } = accessFromScopes(scopes);
  if (fullAccess) return ["Full access"];
  const parts = API_KEY_RESOURCES.filter(({ id }) => access[id] !== "none").map(
    ({ id, label }) => `${label}: ${access[id] === "write" ? "read & write" : "read"}`,
  );
  return parts.length > 0 ? parts : ["No access"];
}

/** A table cell's two lines: both resources, or the first and how many more. */
export function scopeLines(scopes: readonly ApiKeyScope[]): string[] {
  const parts = scopeParts(scopes);
  const [first = "", ...rest] = parts;
  return rest.length > 1 ? [first, `and ${String(rest.length)} more`] : parts;
}

/** A list row's few words: the one thing the key may do, or how many resources it reaches. */
export function scopeSummary(scopes: readonly ApiKeyScope[]): string {
  const parts = scopeParts(scopes);
  return parts.length === 1 ? (parts[0] ?? "") : `${String(parts.length)} resources`;
}

/** A key unused this long is worth a look: it may no longer be needed. */
const STALE_AFTER_MS = 30 * 86_400_000;

export function isStaleKey(lastUsedAt: Date | string, now: number): boolean {
  return now - new Date(lastUsedAt).getTime() > STALE_AFTER_MS;
}

/** How long a new key lives. */
export const KEY_LIFETIMES = [
  { value: "never", label: "Never", days: null },
  { value: "30", label: "In 30 days", days: 30 },
  { value: "90", label: "In 90 days", days: 90 },
  { value: "365", label: "In 1 year", days: 365 },
] as const;

export type KeyLifetime = (typeof KEY_LIFETIMES)[number]["value"];

/** The `expiresAt` to send for a lifetime, or undefined for a key that never expires. */
export function expiryFrom(lifetime: KeyLifetime, now: Date = new Date()): string | undefined {
  const option = KEY_LIFETIMES.find((entry) => entry.value === lifetime);
  if (!option?.days) return undefined;
  return new Date(now.getTime() + option.days * 86_400_000).toISOString();
}

export function isKeyLifetime(value: string): value is KeyLifetime {
  return KEY_LIFETIMES.some((entry) => entry.value === value);
}
