import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import type { WebhookBody } from "#app/features/developers/utils/webhook-form";
import { webhooksQueryOptions } from "#app/features/developers/api/webhook-queries";
import { urlProblem } from "#app/features/developers/utils/endpoint";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { reportFailure } from "#app/lib/error-notice";

function useInvalidateWebhooks() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: webhooksQueryOptions(orgId).queryKey });
  };
}

/** A refused address is told at its field; anything else in a toast. */
function reportUnlessAddress(title: string) {
  const report = reportFailure(title);
  return (error: unknown) => {
    if (urlProblem(error) === null) report(error);
  };
}

/** Creates an endpoint; resolves with its signing secret, shown only this once. */
export function useCreateWebhook() {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async (body: WebhookBody) => unwrap(await api.api.v1.webhooks.post(body)),
    onSuccess: invalidate,
    onError: reportUnlessAddress("Could not add the webhook"),
  });
}

export function useUpdateWebhook(webhookId: string) {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async (body: Partial<WebhookBody>) => unwrap(await api.api.v1.webhooks({ id: webhookId }).patch(body)),
    onSuccess: async () => {
      toast.success("Webhook saved");
      await invalidate();
    },
    onError: reportUnlessAddress("Could not save the webhook"),
  });
}

/** Turns an endpoint on or off. */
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
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (webhookId: string) => unwrap(await api.api.v1.webhooks({ id: webhookId }).delete()),
    onSuccess: async () => {
      toast.success("Webhook deleted");
      // Only the list: reading the deleted endpoint again would fail, and the dialog would wait for that.
      await queryClient.invalidateQueries({ queryKey: webhooksQueryOptions(orgId).queryKey, exact: true });
    },
    onError: reportFailure("Could not delete the webhook"),
  });
}

/** Which secret to rotate, and for how long the old one keeps signing beside the new one (0: it stops at once). */
interface SecretRotation {
  webhookId: string;
  expiresInSeconds: number;
}

/** Issues a new signing secret; resolves with it. */
export function useRotateWebhookSecret() {
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async ({ webhookId, expiresInSeconds }: SecretRotation) => {
      return unwrap(await api.api.v1.webhooks({ id: webhookId })["rotate-secret"].post({ expiresInSeconds }));
    },
    onSuccess: invalidate,
    onError: reportFailure("Could not rotate the secret"),
  });
}

/** Sends a delivery's event again as a new delivery. */
export function useRedeliver(webhookId: string) {
  const invalidate = useInvalidateWebhooks();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (deliveryId: string) =>
      unwrap(await api.api.v1.webhooks({ id: webhookId }).deliveries({ deliveryId }).retry.post()),
    onSuccess: async ({ deliveryId }) => {
      toast.success("Delivery queued again", {
        description: "A new delivery, same event ID.",
        action: {
          label: "Open it",
          onClick: () => {
            void navigate({
              to: "/developers/webhooks/$webhookId/deliveries/$deliveryId",
              params: { webhookId, deliveryId },
            });
          },
        },
      });
      await invalidate();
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
  const invalidate = useInvalidateWebhooks();
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.webhooks({ id: webhookId }).test.post()),
    onSuccess: async () => {
      toast.success("Test event queued", { description: "The list updates by itself when the endpoint answers." });
      await invalidate();
    },
    onError: reportFailure("Could not send the test event"),
  });
}
