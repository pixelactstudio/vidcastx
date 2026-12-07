import type { AuthResult } from "#app/features/auth/utils/auth-result";
import type { SignInValues, SignUpValues } from "#app/features/auth/validator/auth-schema";
import { env } from "#app/env";
import { toAuthResult } from "#app/features/auth/utils/auth-result";
import { errorMessage } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";
import { safeRedirectPath } from "#app/lib/redirect";

export type SocialProvider = "github" | "discord";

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

export function signInWithEmail(values: SignInValues, redirectTo: string | undefined): Promise<AuthResult> {
  return run(
    () => auth.signIn.email({ email: values.email, password: values.password, callbackURL: callbackUrl(redirectTo) }),
    "Could not sign in",
  );
}

export function signUpWithEmail(values: SignUpValues): Promise<AuthResult> {
  return run(
    () => auth.signUp.email({ ...values, callbackURL: callbackUrl(undefined) }),
    "Could not create your account",
  );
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

export function signOut(): Promise<AuthResult> {
  return run(() => auth.signOut(), "Could not sign out");
}
