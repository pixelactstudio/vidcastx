/** Where the API reference sits on the docs site. */
export const API_REFERENCE_PATH = "/docs/api-reference";

/** How a receiver checks that a delivery came from here. */
export const VERIFY_WEBHOOKS_PATH = "/docs/api-reference/verifying-webhooks";

/** The guide to signing playback tokens with a signing key. */
export const SIGNED_PLAYBACK_PATH = "/docs/guides/protect-videos-with-signed-playback";

/**
 * A link to a docs page (the API reference unless `path` says otherwise) for a docs site address
 * (`VITE_DOCS_URL`), or `null` when none is configured.
 */
export function apiReferenceUrl(docsUrl: string | undefined, path: string = API_REFERENCE_PATH): string | null {
  if (!docsUrl) return null;
  return `${docsUrl.replace(/\/+$/, "")}${path}`;
}
