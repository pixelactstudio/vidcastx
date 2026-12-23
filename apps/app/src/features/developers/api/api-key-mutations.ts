import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { ApiKeyInput } from "#app/features/developers/utils/api-key-access";
import { apiKeysQueryOptions } from "#app/features/developers/api/api-key-queries";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

/** Creates a key; resolves with the secret, which the API shows only this once. */
export function useCreateApiKey() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (input: ApiKeyInput) => unwrap(await api.api.v1["api-keys"].post(input)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: apiKeysQueryOptions(orgId).queryKey });
    },
    onError: reportFailure("Could not create the API key"),
  });
}

/** Saves a key's name and scopes; the secret stays the same. */
export function useUpdateApiKey() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async ({ keyId, name, scopes }: { keyId: string } & Omit<ApiKeyInput, "expiresAt">) =>
      unwrap(await api.api.v1["api-keys"]({ id: keyId }).patch({ name, scopes })),
    onSuccess: async () => {
      toast.success("API key saved");
      await queryClient.invalidateQueries({ queryKey: apiKeysQueryOptions(orgId).queryKey });
    },
    onError: reportFailure("Could not save the API key"),
  });
}

export function useRevokeApiKey() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (keyId: string) => unwrap(await api.api.v1["api-keys"]({ id: keyId }).delete()),
    onSuccess: async () => {
      toast.success("API key revoked");
      await queryClient.invalidateQueries({ queryKey: apiKeysQueryOptions(orgId).queryKey });
    },
    onError: reportFailure("Could not revoke the API key"),
  });
}
