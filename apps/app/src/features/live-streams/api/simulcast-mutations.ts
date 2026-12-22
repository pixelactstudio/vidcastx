import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { SimulcastTargetBody, SimulcastTargetPatch } from "#app/features/live-streams/utils/simulcast-form";
import { simulcastTargetsQueryOptions } from "#app/features/live-streams/api/simulcast-queries";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

function useInvalidateTargets(liveStreamId: string) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: simulcastTargetsQueryOptions(orgId, liveStreamId).queryKey });
  };
}

function targetsOf(liveStreamId: string) {
  return api.api.v1["live-streams"]({ id: liveStreamId })["simulcast-targets"];
}

export function useCreateSimulcastTarget(liveStreamId: string) {
  const invalidate = useInvalidateTargets(liveStreamId);
  return useMutation({
    mutationFn: async (body: SimulcastTargetBody) => unwrap(await targetsOf(liveStreamId).post(body)),
    onSuccess: invalidate,
    onError: reportFailure("Could not add the simulcast target"),
  });
}

export function useUpdateSimulcastTarget(liveStreamId: string) {
  const invalidate = useInvalidateTargets(liveStreamId);
  return useMutation({
    mutationFn: async ({ targetId, patch }: { targetId: string; patch: SimulcastTargetPatch }) =>
      unwrap(await targetsOf(liveStreamId)({ targetId }).patch(patch)),
    onSuccess: invalidate,
    onError: reportFailure("Could not save the simulcast target"),
  });
}

export function useReconnectSimulcastTarget(liveStreamId: string) {
  const invalidate = useInvalidateTargets(liveStreamId);
  return useMutation({
    mutationFn: async (targetId: string) => unwrap(await targetsOf(liveStreamId)({ targetId }).reconnect.post()),
    onSuccess: async () => {
      toast.success("Reconnecting the simulcast target");
      await invalidate();
    },
    onError: reportFailure("Could not reconnect the simulcast target"),
  });
}

export function useDeleteSimulcastTarget(liveStreamId: string) {
  const invalidate = useInvalidateTargets(liveStreamId);
  return useMutation({
    mutationFn: async (targetId: string) => unwrap(await targetsOf(liveStreamId)({ targetId }).delete()),
    onSuccess: async () => {
      toast.success("Simulcast target removed");
      await invalidate();
    },
    onError: reportFailure("Could not remove the simulcast target"),
  });
}
