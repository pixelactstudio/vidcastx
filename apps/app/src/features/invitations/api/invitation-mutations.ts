import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { errorMessage, unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

/** Accepting also makes the organization the session's active one. */
export function useAcceptInvitation() {
  return useMutation({
    mutationFn: async (invitationId: string) => unwrapAuth(await auth.organization.acceptInvitation({ invitationId })),
    onError: reportFailure("Could not accept the invitation"),
  });
}

export function useDeclineInvitation() {
  return useMutation({
    mutationFn: async (invitationId: string) => unwrapAuth(await auth.organization.rejectInvitation({ invitationId })),
    onError: reportFailure("Could not decline the invitation"),
  });
}
