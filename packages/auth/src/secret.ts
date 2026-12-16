import { z } from "zod";

/** Signing secrets shorter than this are refused in production. */
export const MIN_SECRET_LENGTH = 32;

/** Values from the example env files and docs, which must never sign anything in production. */
const PLACEHOLDERS = new Set([
  "supersecret",
  "super_secret_random_string_for_signing_tokens",
  "transcoder_shared_secret",
  "changeme",
  "change-me",
  "secret",
  "unused",
]);

/** Why `value` cannot be a production signing secret, or null when it can. */
export function secretProblem(value: string, production: boolean): string | null {
  if (!production) return null;
  if (PLACEHOLDERS.has(value.trim().toLowerCase())) {
    return "is an example value. Generate a secret with `openssl rand -hex 32`.";
  }
  if (value.length < MIN_SECRET_LENGTH) {
    return `must be at least ${String(MIN_SECRET_LENGTH)} characters in production. Generate one with \`openssl rand -hex 32\`.`;
  }
  return null;
}

/**
 * A signing secret: any non-empty value in development and tests, at least
 * 32 characters and no known example value when `production`.
 */
export function signingSecret(production: boolean) {
  return z
    .string()
    .min(1)
    .superRefine((value, context) => {
      const problem = secretProblem(value, production);
      if (problem) context.addIssue({ code: "custom", message: problem });
    });
}
