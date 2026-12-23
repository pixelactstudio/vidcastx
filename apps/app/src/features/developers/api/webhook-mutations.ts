import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { WebhookBody } from "#app/features/developers/utils/webhook-form";
import { deliveriesKey, webhooksQueryOptions } from "#app/features/developers/api/webhook-queries";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

function useInvalidateWebhooks() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: webhooksQueryOptions(orgId).queryKey });
  };
}

/** Creates an endpoint; resolves with its signing secret, shown only this once. */
export function useCreateWebhook() {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async (body: WebhookBody) => unwrap(await api.api.v1.webhooks.post(body)),
    onSuccess: invalidate,
    onError: reportFailure("Could not create the webhook"),
  });
}

export function useUpdateWebhook(webhookId: string) {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async (body: WebhookBody) => unwrap(await api.api.v1.webhooks({ id: webhookId }).patch(body)),
    onSuccess: invalidate,
    onError: reportFailure("Could not save the webhook"),
  });
}

/** Turns an endpoint on or off from its switch. */
export function useSetWebhookEnabled() {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async ({ webhookId, enabled }: { webhookId: string; enabled: boolean }) =>
      unwrap(await api.api.v1.webhooks({ id: webhookId }).patch({ enabled })),
    onSuccess: invalidate,
    onError: reportFailure("Could not save the webhook"),
  });
}

export function useDeleteWebhook() {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async (webhookId: string) => unwrap(await api.api.v1.webhooks({ id: webhookId }).delete()),
    onSuccess: async () => {
      toast.success("Webhook deleted");
      await invalidate();
    },
    onError: reportFailure("Could not delete the webhook"),
  });
}

/** Which secret to rotate, and for how long the old one keeps signing beside the new one (0: it stops at once). */
interface SecretRotation {
  webhookId: string;
  expiresInSeconds: number;
}

/** Issues a new signing secret; resolves with it. Given only an ID, the old one stops verifying at once. */
export function useRotateWebhookSecret() {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async (rotation: string | SecretRotation) => {
      const { webhookId, expiresInSeconds } =
        typeof rotation === "string" ? { webhookId: rotation, expiresInSeconds: 0 } : rotation;
      return unwrap(await api.api.v1.webhooks({ id: webhookId })["rotate-secret"].post({ expiresInSeconds }));
    },
    onSuccess: invalidate,
    onError: reportFailure("Could not rotate the secret"),
  });
}

/** Sends a delivery's event again as a new delivery. */
export function useRedeliver(webhookId: string) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (deliveryId: string) =>
      unwrap(await api.api.v1.webhooks({ id: webhookId }).deliveries({ deliveryId }).retry.post()),
    onSuccess: async () => {
      toast.success("Delivery queued again");
      await queryClient.invalidateQueries({ queryKey: deliveriesKey(orgId, webhookId) });
    },
    onError: reportFailure("Could not resend the delivery"),
  });
}

/** Sends every event that never reached the endpoint again; resolves with how many were queued. */
export function useRetryFailedDeliveries(webhookId: string) {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.webhooks({ id: webhookId }).deliveries["retry-failed"].post({})),
    onSuccess: async ({ queued }) => {
      toast.success(queued === 1 ? "1 event queued again" : `${String(queued)} events queued again`);
      await invalidate();
    },
    onError: reportFailure("Could not resend the failed events"),
  });
}

export function useSendTestEvent(webhookId: string) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.webhooks({ id: webhookId }).test.post()),
    onSuccess: async () => {
      toast.success("Test event queued");
      await queryClient.invalidateQueries({ queryKey: deliveriesKey(orgId, webhookId) });
    },
    onError: reportFailure("Could not send the test event"),
  });
}
