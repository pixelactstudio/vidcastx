import { errorMessage } from "#app/lib/api-error";

/** Better Auth's answers to a wrong secret, in the words the dialogs use. */
const MESSAGES: Partial<Record<string, string>> = {
  "Invalid password": "This is not your password.",
  "Invalid code": "This code is not right. Wait for the next one and try again.",
};

export function authErrorMessage(error: unknown): string {
  const message = errorMessage(error);
  return MESSAGES[message] ?? message;
}

/** The organizations a refusal to delete the account names, or null for any other error. */
export function soleOwnerOf(error: unknown): string | null {
  return /^You are the only owner of (.+?)\. Make someone else/.exec(errorMessage(error))?.[1] ?? null;
}
