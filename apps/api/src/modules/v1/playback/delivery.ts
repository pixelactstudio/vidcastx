import { env } from "@server/env";

/**
 * How the CDN checks access to a signed video's segments:
 * - `none`: it does not, so signed videos keep presigned segment URLs and are never cached.
 * - `token`: the edge verifies the playback token carried as `?token=` (Cloudflare Worker, nginx).
 * - `bunny`: Bunny token authentication; the API signs each URL with the pull zone's key.
 */
export type EdgeAuth = { kind: "none" } | { kind: "token" } | { kind: "bunny"; tokenKey: string };

/**
 * Where players get segments: presigned storage URLs, or stable URLs on a CDN whose origin is this
 * API (`GET /api/v1/playback/:playbackId/segments/…`).
 */
export type DeliveryConfig = { mode: "presigned" } | CdnDelivery;

/** CDN delivery: `cdnUrl` is the CDN's scheme and host, `edgeAuth` how it guards signed videos. */
export interface CdnDelivery {
  mode: "cdn";
  cdnUrl: string;
  edgeAuth: EdgeAuth;
}

/** The settings `resolveDeliveryConfig` reads (the `PLAYBACK_*` environment variables). */
export interface DeliverySettings {
  PLAYBACK_DELIVERY: "presigned" | "cdn";
  PLAYBACK_CDN_URL?: string | undefined;
  PLAYBACK_CDN_EDGE_AUTH: "none" | "token" | "bunny";
  PLAYBACK_CDN_BUNNY_TOKEN_KEY?: string | undefined;
}

/** A combination of delivery settings that cannot work. Thrown at startup. */
export class DeliveryConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeliveryConfigError";
  }
}

/**
 * The CDN's base URL without a trailing slash. Only scheme and host: the CDN mirrors the API's
 * paths, and Bunny tokens sign the path the edge sees, so a path prefix would break both.
 */
function cdnBaseUrl(value: string | undefined): string {
  if (!value) throw new DeliveryConfigError("PLAYBACK_DELIVERY=cdn needs PLAYBACK_CDN_URL");
  const url = new URL(value);
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    throw new DeliveryConfigError("PLAYBACK_CDN_URL must be a scheme and host only, e.g. https://cdn.example.com");
  }
  return url.origin;
}

function edgeAuth(settings: DeliverySettings): EdgeAuth {
  switch (settings.PLAYBACK_CDN_EDGE_AUTH) {
    case "none": {
      return { kind: "none" };
    }
    case "token": {
      return { kind: "token" };
    }
    case "bunny": {
      const tokenKey = settings.PLAYBACK_CDN_BUNNY_TOKEN_KEY;
      if (!tokenKey) throw new DeliveryConfigError("PLAYBACK_CDN_EDGE_AUTH=bunny needs PLAYBACK_CDN_BUNNY_TOKEN_KEY");
      return { kind: "bunny", tokenKey };
    }
  }
}

/** The delivery configuration the settings describe; throws `DeliveryConfigError` when they cannot work. */
export function resolveDeliveryConfig(settings: DeliverySettings): DeliveryConfig {
  // Anything but `cdn` is presigned: with SKIP_ENV_VALIDATION (the OpenAPI export) the value may be unset.
  if (settings.PLAYBACK_DELIVERY !== "cdn") return { mode: "presigned" };
  return { mode: "cdn", cdnUrl: cdnBaseUrl(settings.PLAYBACK_CDN_URL), edgeAuth: edgeAuth(settings) };
}

let active: DeliveryConfig = resolveDeliveryConfig(env);

/** The live delivery configuration, read once from the environment. */
export function deliveryConfig(): DeliveryConfig {
  return active;
}

/** Test seam: switch between presigned and CDN delivery. */
export function setDeliveryConfig(next: DeliveryConfig): void {
  active = next;
}
