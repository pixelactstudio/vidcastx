import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";

import type { SocialProviderId } from "#app/features/settings/validator/settings-schema";
import { env } from "#app/env";
import { api } from "#app/lib/api";
import { errorMessage, unwrap, unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";
import { queryKeys } from "#app/lib/query-keys";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

/** For a failure the dialog that asked shows under its field. */
function logFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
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

/** Stores a new profile photo; the shell reads it from the session, so the route data reloads. */
export function useUploadPhoto() {
  const router = useRouter();
  return useMutation({
    mutationFn: async (image: File) => unwrap(await api.api.v1.me.photo.post({ image })),
    onSuccess: async () => {
      toast.success("Photo saved");
      await router.invalidate();
    },
    onError: reportFailure("Could not save the photo"),
  });
}

export function useRemovePhoto() {
  const router = useRouter();
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.me.photo.delete()),
    onSuccess: async () => {
      toast.success("Photo removed");
      await router.invalidate();
    },
    onError: reportFailure("Could not remove the photo"),
  });
}

/**
 * Asks to sign in with another address. A verified account gets a link at the new address and keeps the
 * old one until it is opened; an unverified one (a server that does not verify) changes at once.
 */
export function useChangeEmail(verified: boolean) {
  const router = useRouter();
  return useMutation({
    mutationFn: async (newEmail: string) =>
      unwrapAuth(await auth.changeEmail({ newEmail, callbackURL: `${env.VITE_APP_URL}/settings/account` })),
    onSuccess: async (_result, newEmail) => {
      if (verified) {
        toast.success("Check your new inbox", {
          description: `${newEmail} gets a link. Open it to change your address.`,
        });
        return;
      }
      toast.success("Email changed");
      await router.invalidate();
    },
    onError: reportFailure("Could not change the email address"),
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
    onError: logFailure("Could not change the password"),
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
    /** `id` is the account's own id from `listAccounts`, not the provider's id for the user. */
    mutationFn: async ({ id }: { id: string; provider: string }) =>
      unwrapAuth(await auth.unlinkAccount({ accountId: id })),
    onSuccess: async (_result, { provider }) => {
      toast.success(`${provider} disconnected`);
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
    onError: logFailure("Could not delete the account"),
  });
}

const TwoFactorSetupSchema = z.object({ totpURI: z.string(), backupCodes: z.array(z.string()) });
const BackupCodesSchema = z.object({ backupCodes: z.array(z.string()) });

/** An authenticator-app setup: the URI to add and the one-time backup codes. */
export type TwoFactorSetup = z.infer<typeof TwoFactorSetupSchema>;

/**
 * Calls one of Better Auth's two-factor routes. The password goes only when the account has one: an
 * account that signs in with a provider only is let through without (`allowPasswordless`).
 */
async function twoFactorCall(path: string, body: Record<string, string>): Promise<unknown> {
  return unwrapAuth(await auth.$fetch<unknown>(path, { method: "POST", body }));
}

function passwordBody(password: string): Record<string, string> {
  return password === "" ? {} : { password };
}

/** `inline` leaves a failure to the dialog, which shows it under its field; otherwise it is a toast. */
interface TwoFactorFailure {
  inline?: boolean;
}

/** Starts two-factor setup (DATA-09): nothing changes at sign-in until a code from the app is verified. */
export function useStartTwoFactor({ inline = false }: TwoFactorFailure = {}) {
  const fail = inline ? logFailure : reportFailure;
  return useMutation({
    mutationFn: async (password: string): Promise<TwoFactorSetup> =>
      TwoFactorSetupSchema.parse(await twoFactorCall("/two-factor/enable", passwordBody(password))),
    onError: fail("Could not start two-factor setup"),
  });
}

/** Confirms setup with a code from the app; from then on, sign-in asks for one. */
export function useConfirmTwoFactor({ inline = false }: TwoFactorFailure = {}) {
  const router = useRouter();
  const fail = inline ? logFailure : reportFailure;
  return useMutation({
    mutationFn: async (code: string) => twoFactorCall("/two-factor/verify-totp", { code }),
    onSuccess: async () => {
      toast.success("Two-factor authentication is on");
      await router.invalidate();
    },
    onError: fail("That code did not work"),
  });
}

/** Replaces the backup codes; the old ones stop working. */
export function useRegenerateBackupCodes() {
  return useMutation({
    mutationFn: async (password: string) =>
      BackupCodesSchema.parse(await twoFactorCall("/two-factor/generate-backup-codes", passwordBody(password)))
        .backupCodes,
    onError: logFailure("Could not create new backup codes"),
  });
}

export function useDisableTwoFactor() {
  const router = useRouter();
  return useMutation({
    mutationFn: async (password: string) => twoFactorCall("/two-factor/disable", passwordBody(password)),
    onSuccess: async () => {
      toast.success("Two-factor authentication is off");
      await router.invalidate();
    },
    onError: logFailure("Could not turn two-factor authentication off"),
  });
}
