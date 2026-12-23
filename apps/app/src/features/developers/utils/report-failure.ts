import { toast } from "sonner";

import { errorMessage } from "#app/lib/api-error";

/** A mutation's failure as a toast that stays: what could not be done, and the server's sentence. */
export function reportFailure(title: string) {
  return (error: unknown) => {
    console.error(title, error);
    toast.error(title, { description: errorMessage(error, ""), duration: Infinity });
  };
}
