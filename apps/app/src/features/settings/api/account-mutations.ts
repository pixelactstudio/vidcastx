import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";

import { errorMessage, unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";
import type { SocialProviderId } from "#app/features/settings/validator/settings-schema";
import { queryKeys } from "#app/lib/query-keys";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message));
  };
}

function useRefreshAccount(userId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.account(userId) });
  };
}

/** Renames the user; the shell reads the name from the session, so the route data reloads. */
export function useUpdateProfile() {
  const router = useRouter();
  return useMutation({
    mutationFn: async (name: string) => unwrapAuth(await auth.updateUser({ name })),
    onSuccess: async () => {
      toast.success("Profile saved");
      await router.invalidate();
    },
    onError: reportFailure("Could not save the profile"),
  });
}

export function useChangePassword(userId: string) {
  const refresh = useRefreshAccount(userId);
  return useMutation({
    mutationFn: async (input: { currentPassword: string; newPassword: string; revokeOtherSessions: boolean }) =>
      unwrapAuth(await auth.changePassword(input)),
    onSuccess: async () => {
      toast.success("Password changed");
      await refresh();
    },
    onError: reportFailure("Could not change the password"),
  });
}

export function useRevokeSession(userId: string) {
  const refresh = useRefreshAccount(userId);
  return useMutation({
    mutationFn: async (token: string) => unwrapAuth(await auth.revokeSession({ token })),
    onSuccess: async () => {
      toast.success("Signed out that device");
      await refresh();
    },
    onError: reportFailure("Could not sign out that device"),
  });
}

export function useRevokeOtherSessions(userId: string) {
  const refresh = useRefreshAccount(userId);
  return useMutation({
    mutationFn: async () => unwrapAuth(await auth.revokeOtherSessions()),
    onSuccess: async () => {
      toast.success("Signed out every other device");
      await refresh();
    },
    onError: reportFailure("Could not sign out the other devices"),
  });
}

/** Sends the browser to the provider; it comes back to `callbackURL` with the account linked. */
export function useLinkSocial() {
  return useMutation({
    mutationFn: async (provider: SocialProviderId) =>
      unwrapAuth(await auth.linkSocial({ provider, callbackURL: window.location.href })),
    onError: reportFailure("Could not connect the account"),
  });
}

export function useUnlinkAccount(userId: string) {
  const refresh = useRefreshAccount(userId);
  return useMutation({
    /** `accountId` is the account's own id from `listAccounts`, not the provider's id for the user. */
    mutationFn: async (accountId: string) => unwrapAuth(await auth.unlinkAccount({ accountId })),
    onSuccess: async () => {
      toast.success("Account disconnected");
      await refresh();
    },
    onError: reportFailure("Could not disconnect the account"),
  });
}

/**
 * Schedules the account for deletion; the API signs it out everywhere at once. A password is needed when the
 * account has one.
 */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async (password: string | undefined) => unwrapAuth(await auth.deleteUser({ password })),
    onSuccess: () => {
      window.location.assign("/sign-in");
    },
    onError: reportFailure("Could not delete the account"),
  });
}
