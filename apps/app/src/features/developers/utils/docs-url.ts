/** Where the API reference sits on the docs site. */
export const API_REFERENCE_PATH = "/docs/api-reference";

/**
 * The API reference link for a docs site address (`VITE_DOCS_URL`), or `null`
 * when none is configured.
 */
export function apiReferenceUrl(docsUrl: string | undefined): string | null {
  if (!docsUrl) return null;
  return `${docsUrl.replace(/\/+$/, "")}${API_REFERENCE_PATH}`;
}
