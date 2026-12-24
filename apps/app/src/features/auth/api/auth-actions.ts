import type { AuthResult } from "#app/features/auth/utils/auth-result";
import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import type { SignInValues, SignUpValues } from "#app/features/auth/validator/auth-schema";
import { env } from "#app/env";
import { needsSecondFactor, signedInAfterSignUp, toAuthResult } from "#app/features/auth/utils/auth-result";
import { captchaFetchOptions } from "#app/features/auth/utils/captcha";
import { resetPasswordUrl } from "#app/features/auth/utils/reset-link";
import { errorMessage } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";
import { safeRedirectPath } from "#app/lib/redirect";

function callbackUrl(redirectTo: string | undefined): string {
  return `${env.VITE_APP_URL}${safeRedirectPath(redirectTo)}`;
}

/** Calls a Better-Auth client method and maps both rejections and `error` results. */
async function run(action: () => Promise<{ error: unknown }>, fallback: string): Promise<AuthResult> {
  try {
    const { error } = await action();
    return toAuthResult(error, fallback);
  } catch (error) {
    console.error(fallback, error);
    return { ok: false, message: errorMessage(error, fallback), code: null, emailNotVerified: false };
  }
}

/** A sign-in that worked, or needs the second step (`twoFactor`) before the session exists. */
export type SignInResult = { ok: true; twoFactor: boolean } | Extract<AuthResult, { ok: false }>;

/** `captchaToken` is the answer to the server's captcha, or `null` when it has none. */
export async function signInWithEmail(
  values: SignInValues,
  redirectTo: string | undefined,
  captchaToken: string | null = null,
): Promise<SignInResult> {
  const fallback = "Could not sign in";
  try {
    const { data, error } = await auth.signIn.email({
      email: values.email,
      password: values.password,
      rememberMe: values.rememberMe,
      callbackURL: callbackUrl(redirectTo),
      fetchOptions: captchaFetchOptions(captchaToken),
    });
    const failure = toAuthResult(error, fallback);
    if (!failure.ok) return failure;
    return { ok: true, twoFactor: needsSecondFactor(data) };
  } catch (error) {
    console.error(fallback, error);
    return { ok: false, message: errorMessage(error, fallback), code: null, emailNotVerified: false };
  }
}

/**
 * The second step of a sign-in (DATA-09): a code from the authenticator app, or a backup code. With
 * `trustDevice`, this browser skips the step for 30 days.
 */
export function verifySecondFactor(input: {
  code: string;
  method: "totp" | "backup";
  trustDevice: boolean;
}): Promise<AuthResult> {
  const path = input.method === "totp" ? "/two-factor/verify-totp" : "/two-factor/verify-backup-code";
  return run(
    () => auth.$fetch(path, { method: "POST", body: { code: input.code, trustDevice: input.trustDevice } }),
    "That code did not work",
  );
}

export type SignUpResult = { ok: true; signedIn: boolean } | Extract<AuthResult, { ok: false }>;

/**
 * Creates the account. `signedIn` is false while email verification is still
 * pending (the person must open the emailed link first).
 */
export async function signUpWithEmail(
  values: SignUpValues,
  redirectTo: string | undefined,
  captchaToken: string | null = null,
): Promise<SignUpResult> {
  const fallback = "Could not create your account";
  try {
    const { data, error } = await auth.signUp.email({
      ...values,
      callbackURL: callbackUrl(redirectTo),
      fetchOptions: captchaFetchOptions(captchaToken),
    });
    const failure = toAuthResult(error, fallback);
    if (!failure.ok) return failure;
    return { ok: true, signedIn: signedInAfterSignUp(data) };
  } catch (error) {
    console.error(fallback, error);
    return { ok: false, message: errorMessage(error, fallback), code: null, emailNotVerified: false };
  }
}

/** Redirects the browser to the OAuth provider; one that refuses sends it back to the sign-in page. */
export function signInWithProvider(provider: SocialProvider, redirectTo: string | undefined): Promise<AuthResult> {
  const back = new URLSearchParams({ failed: provider, ...(redirectTo ? { redirect: redirectTo } : {}) });
  return run(
    () =>
      auth.signIn.social({
        provider,
        callbackURL: callbackUrl(redirectTo),
        errorCallbackURL: `${env.VITE_APP_URL}/sign-in?${back.toString()}`,
      }),
    `Could not sign in with ${provider}`,
  );
}

export function resendVerificationEmail(email: string): Promise<AuthResult> {
  return run(
    () => auth.sendVerificationEmail({ email, callbackURL: callbackUrl(undefined) }),
    "Could not send the verification email",
  );
}

/** Emails a reset link. The server answers the same whether or not the address has an account. */
export function requestPasswordReset(email: string, captchaToken: string | null = null): Promise<AuthResult> {
  return run(
    () =>
      auth.requestPasswordReset({
        email,
        redirectTo: resetPasswordUrl(env.VITE_APP_URL),
        fetchOptions: captchaFetchOptions(captchaToken),
      }),
    "Could not send the reset email",
  );
}

export function resetPassword(newPassword: string, token: string): Promise<AuthResult> {
  return run(() => auth.resetPassword({ newPassword, token }), "Could not reset your password");
}

export function signOut(): Promise<AuthResult> {
  return run(() => auth.signOut(), "Could not sign out");
}
