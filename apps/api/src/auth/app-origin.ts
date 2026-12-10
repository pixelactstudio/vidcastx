/**
 * The web app's address, where invitation, verification and reset links
 * lead: `APP_URL`, else the first trusted origin, without a trailing slash.
 * Both are undefined only when env validation is skipped (the OpenAPI export).
 */
export function webAppOrigin(values: {
  APP_URL?: string | undefined;
  TRUSTED_ORIGINS?: readonly string[] | undefined;
}): string {
  const origin = values.APP_URL ?? values.TRUSTED_ORIGINS?.[0] ?? "http://localhost:4000";
  return origin.replace(/\/+$/, "");
}
