import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

export type NotificationPreferences = Treaty.Data<(typeof api.api.v1.me.notifications)["get"]>;

/** Which product emails the signed-in person gets (CFGO-11). */
export function notificationPreferencesQueryOptions(userId: string) {
  return queryOptions({
    queryKey: [...queryKeys.account(userId), "notifications"] as const,
    queryFn: async () => unwrap(await api.api.v1.me.notifications.get()),
  });
}

/** Turns one email on or off; the cache takes the API's answer. */
export function useUpdateNotificationPreferences(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<NotificationPreferences>) =>
      unwrap(await api.api.v1.me.notifications.patch(patch)),
    onSuccess: (preferences) => {
      queryClient.setQueryData(notificationPreferencesQueryOptions(userId).queryKey, preferences);
      toast.success("Notification settings saved");
    },
    onError: (error) => {
      console.error("Could not save the notification settings", error);
      toast.error(errorMessage(error, "Could not save the notification settings"), { duration: Infinity });
    },
  });
}
