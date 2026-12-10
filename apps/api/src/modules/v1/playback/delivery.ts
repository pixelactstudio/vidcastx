import type { PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import { env } from "@server/env";

import type { PlaybackTarget } from "./token";
import type { SegmentAccess } from "./urls";
import { bunnyTokenQuery, verifyBunnyToken } from "./bunny-token";
import { playbackTokenExpiry } from "./token";
import { segmentPath, segmentsPathPrefix, tokenQuery } from "./urls";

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

/** A year: segments never change under their URL (the URL carries the playlist version or live session). */
export const IMMUTABLE = "public, max-age=31536000, immutable";

/** Browser cache rules of a signed file: private, and never past the token's expiry. */
export function signedCacheControl(expiresAt: Date, now = new Date()): string {
  const seconds = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  return `private, max-age=${String(seconds)}`;
}

/** A verified playback token, when it expires, and the token a CDN edge can check in its place. */
export interface PlaybackGrant {
  token: string;
  expiresAt: Date;
  edgeToken: string;
}

/** What a request for a file on the CDN path carries in its query: a playback token, or Bunny's. */
export interface SegmentCredentials {
  token: string | undefined;
  expires: string | undefined;
  tokenPath: string | undefined;
}

/** Who a file belongs to, as far as delivery cares: its playback ID and whether it is signed. */
export interface DeliveryTarget {
  playbackId: string;
  policy: PlaybackPolicy;
}

/** A plain file name: no path, no query. */
const PLAIN_FILE = /^[\w-]+\.\w+$/;

/**
 * The query that admits a viewer to a signed video's files until the token expires: the playback
 * token itself, or a Bunny token that expires with it and covers only this video's signed files.
 */
function signedQuery(config: CdnDelivery, playbackId: string, grant: PlaybackGrant): string {
  if (config.edgeAuth.kind === "bunny") {
    const expires = Math.floor(grant.expiresAt.getTime() / 1000);
    return `?${bunnyTokenQuery(config.edgeAuth.tokenKey, segmentsPathPrefix(playbackId, "signed"), expires)}`;
  }
  return tokenQuery(grant.edgeToken);
}

/**
 * Whether `target`'s files go through the CDN. Public videos always do in CDN mode. Signed videos
 * only when the CDN checks tokens at the edge: without that check a cached file would be served to
 * anyone, so they keep presigned URLs.
 */
export function deliversThroughCdn(target: DeliveryTarget, config: DeliveryConfig = deliveryConfig()): boolean {
  if (config.mode !== "cdn") return false;
  return target.policy === "public" || config.edgeAuth.kind !== "none";
}

/**
 * The one place a CDN URL for a playback file is made (segments, storyboard sheets, live parts):
 * `<PLAYBACK_CDN_URL>/api/v1/playback/<id>/segments/<public|signed>/<version>/<file>`, plus the
 * token (or Bunny token) for a signed video, valid no longer than `grant`.
 *
 * Returns null when the file must be presigned instead: presigned mode, a signed video without an
 * edge check or without a grant, or a `file` that is not a plain file name. `version` must change
 * whenever the file's bytes may change, because the CDN keeps it for a year; the origin route maps
 * it back to a folder (`PlaybackService.authorizeSegment`).
 */
export function cdnFileUrl(
  target: DeliveryTarget,
  version: string,
  file: string,
  grant: PlaybackGrant | undefined,
): string | null {
  const config = deliveryConfig();
  if (config.mode !== "cdn" || !deliversThroughCdn(target, config) || !PLAIN_FILE.test(file)) return null;
  if (target.policy === "public") return `${config.cdnUrl}${segmentPath(target.playbackId, "public", version, file)}`;
  if (!grant) return null;
  const path = segmentPath(target.playbackId, "signed", version, file);
  return `${config.cdnUrl}${path}${signedQuery(config, target.playbackId, grant)}`;
}

/** The origin's verdict on a file request: allowed (until `expiresAt`, null for public) or refused. */
export type CredentialCheck =
  | { ok: true; expiresAt: Date | null }
  | { ok: false; code: 401 | 403 | 404; error: string };

/**
 * Whether a request for one of `playbackId`'s files under `access` may be served by the origin,
 * and until when: public files need nothing; signed files need the credential the edge checks
 * (the playback token, or the Bunny token in Bunny mode), and are refused (404) without an edge
 * check, since their URLs are never handed out then.
 */
export async function checkFileCredentials(
  target: PlaybackTarget,
  access: SegmentAccess,
  credentials: SegmentCredentials,
): Promise<CredentialCheck> {
  const { playbackId } = target;
  const config = deliveryConfig();
  if (config.mode !== "cdn") return { ok: false, code: 404, error: "Segment not found" };
  if (access === "public") return { ok: true, expiresAt: null };
  if (config.edgeAuth.kind === "none") return { ok: false, code: 404, error: "Segment not found" };
  if (!credentials.token) return { ok: false, code: 401, error: "Playback token required" };
  const refused = { ok: false, code: 403, error: "Invalid or expired playback token" } as const;
  if (config.edgeAuth.kind === "bunny") {
    const expires = Number(credentials.expires);
    const presented = { token: credentials.token, expires, tokenPath: credentials.tokenPath ?? "" };
    const prefix = segmentsPathPrefix(playbackId, "signed");
    return verifyBunnyToken(config.edgeAuth.tokenKey, presented, prefix)
      ? { ok: true, expiresAt: new Date(expires * 1000) }
      : refused;
  }
  const expiresAt = await playbackTokenExpiry(credentials.token, target);
  return expiresAt ? { ok: true, expiresAt } : refused;
}
