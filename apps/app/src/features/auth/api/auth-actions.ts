import type { AuthResult } from "#app/features/auth/utils/auth-result";
import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import type { SignInValues, SignUpValues } from "#app/features/auth/validator/auth-schema";
import { env } from "#app/env";
import { signedInAfterSignUp, toAuthResult } from "#app/features/auth/utils/auth-result";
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
    return { ok: false, message: errorMessage(error, fallback), emailNotVerified: false };
  }
}

/** `captchaToken` is the answer to the server's captcha, or `null` when it has none. */
export function signInWithEmail(
  values: SignInValues,
  redirectTo: string | undefined,
  captchaToken: string | null = null,
): Promise<AuthResult> {
  return run(
    () =>
      auth.signIn.email({
        email: values.email,
        password: values.password,
        callbackURL: callbackUrl(redirectTo),
        fetchOptions: captchaFetchOptions(captchaToken),
      }),
    "Could not sign in",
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
    return { ok: false, message: errorMessage(error, fallback), emailNotVerified: false };
  }
}

/** Redirects the browser to the OAuth provider. */
export function signInWithProvider(provider: SocialProvider, redirectTo: string | undefined): Promise<AuthResult> {
  return run(
    () => auth.signIn.social({ provider, callbackURL: callbackUrl(redirectTo) }),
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
