/** Where signed-in users land by default. */
export const DEFAULT_REDIRECT = "/library";

/**
 * A post-sign-in redirect that stays on this site. Anything that is not a
 * plain absolute path (`https://evil.example`, `//evil.example`, `/\evil`)
 * falls back to the default.
 */
export function safeRedirectPath(value: string | undefined): string {
  if (!value?.startsWith("/")) return DEFAULT_REDIRECT;
  if (value.startsWith("//") || value.startsWith("/\\")) return DEFAULT_REDIRECT;
  if (value.includes("\n") || value.includes("\r")) return DEFAULT_REDIRECT;
  return value;
}
