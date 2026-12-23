import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { signingKeysQueryOptions } from "#app/features/developers/api/signing-key-queries";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

/** Creates a key pair; resolves with the private key, which the API shows only this once. */
export function useCreateSigningKey() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (name: string) => unwrap(await api.api.v1["signing-keys"].post({ name })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: signingKeysQueryOptions(orgId).queryKey });
    },
    onError: reportFailure("Could not create the signing key"),
  });
}

export function useRevokeSigningKey() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (keyId: string) => unwrap(await api.api.v1["signing-keys"]({ id: keyId }).delete()),
    onSuccess: async () => {
      toast.success("Signing key revoked");
      await queryClient.invalidateQueries({ queryKey: signingKeysQueryOptions(orgId).queryKey });
    },
    onError: reportFailure("Could not revoke the signing key"),
  });
}
