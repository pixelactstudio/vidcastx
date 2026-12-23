import { toast } from "sonner";

import { errorMessage } from "#app/lib/api-error";

/** A refusal as a notice says it: what happened, then what to do. */
export interface ErrorNotice {
  title: string;
  text?: string;
}

/** The refusals the server has a stable code for, in the design's words. */
const BY_CODE: ReadonlyMap<string, ErrorNotice> = new Map([
  ["SIGN_UP_INVITE_ONLY", { title: "This address was not invited", text: "Use the link in your invitation email." }],
  [
    "SIGN_UP_DOMAIN_NOT_ALLOWED",
    { title: "This email domain is not allowed", text: "Use your work address or ask for an invitation." },
  ],
  ["INVALID_CODE", { title: "That code did not work", text: "Wait for the next one in your app and try again." }],
  ["INVALID_BACKUP_CODE", { title: "That backup code did not work", text: "Each code works once: try another one." }],
  [
    "YOU_ARE_NOT_ALLOWED_TO_CREATE_A_NEW_ORGANIZATION",
    { title: "You cannot create an organization here", text: "Ask for an invitation to an existing one." },
  ],
]);

/** Any other refusal keeps the server's own sentence. */
export function errorNotice({ code, message }: { code: string | null; message: string }): ErrorNotice {
  return BY_CODE.get(code ?? "") ?? { title: message };
}

/** A failed action as a toast that stays: what could not be done, and the server's reason. */
export function failureToast(title: string, reason?: string, retry?: () => void): void {
  toast.error(title, {
    description: reason === title ? undefined : reason,
    duration: Infinity,
    ...(retry ? { action: { label: "Try again", onClick: retry } } : {}),
  });
}

/** For a mutation's `onError`: logs the error and says what could not be done. */
export function reportFailure(title: string, retry?: () => void) {
  return (error: unknown) => {
    console.error(title, error);
    failureToast(title, errorMessage(error, ""), retry);
  };
}
