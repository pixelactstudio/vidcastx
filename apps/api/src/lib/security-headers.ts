/**
 * Headers every API response carries. The API serves JSON, playlists and media, never pages, so
 * nothing may frame it and browsers must not guess content types. HSTS is sent only when the API's
 * public address is https, so a plain-http local install is never pinned to https.
 */
export function apiSecurityHeaders(publicUrl: string | undefined): Record<string, string> {
  return {
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    ...(publicUrl?.startsWith("https://") ? { "strict-transport-security": "max-age=31536000" } : {}),
  };
}
