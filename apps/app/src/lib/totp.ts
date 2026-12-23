/**
 * The secret in an `otpauth://totp/...` URI, grouped in fours so it can be typed into an authenticator
 * app by hand. Empty when the URI carries none.
 */
export function totpSecret(uri: string): string {
  const query = uri.split("?")[1] ?? "";
  const secret = new URLSearchParams(query).get("secret") ?? "";
  return secret.replaceAll(/(.{4})(?=.)/g, "$1 ");
}
