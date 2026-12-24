import { z } from "zod";

export type AuthResult = { ok: true } | { ok: false; message: string; code: string | null; emailNotVerified: boolean };

const AuthErrorSchema = z.object({
  message: z.string().optional(),
  code: z.string().optional(),
});

const EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED";

/** Turns a Better-Auth client `error` (or its absence) into a UI-friendly result. */
export function toAuthResult(error: unknown, fallback: string): AuthResult {
  if (error === null || error === undefined) return { ok: true };
  const parsed = AuthErrorSchema.safeParse(error);
  const message = parsed.success && parsed.data.message ? parsed.data.message : fallback;
  const code = parsed.success ? (parsed.data.code ?? null) : null;
  return { ok: false, message, code, emailNotVerified: code === EMAIL_NOT_VERIFIED };
}

/**
 * Whether a sign-up response carries a session. The server withholds the
 * token while email verification is still pending, so the person has to
 * check their inbox before they can sign in.
 */
export function signedInAfterSignUp(data: { token?: string | null | undefined } | null | undefined): boolean {
  return typeof data?.token === "string" && data.token.length > 0;
}

const TwoFactorRedirectSchema = z.object({ twoFactorRedirect: z.literal(true) });

/**
 * Whether a sign-in answer asks for the second step: the account has two-factor on, so the server holds
 * the session back until a code from the app (or a backup code) is given (DATA-09).
 */
export function needsSecondFactor(data: unknown): boolean {
  return TwoFactorRedirectSchema.safeParse(data).success;
}
