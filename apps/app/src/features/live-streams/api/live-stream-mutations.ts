import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type {
  CreateLiveStreamBody,
  UpdateLiveStreamBody,
} from "#app/features/live-streams/validator/live-stream-schema";
import { liveStreamQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

const liveStreams = api.api.v1["live-streams"];

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

/** After a change: put the stream the API returned in the cache and refresh everything else about streams. */
function useStoreStream() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  // A change answers with the stream's settings and status, not its activity: keep the cached one.
  return async (stream: Omit<LiveStream, "viewers" | "sessionCount" | "lastSession">) => {
    queryClient.setQueryData(liveStreamQueryOptions(orgId, stream.id).queryKey, (cached) =>
      cached ? { ...cached, ...stream } : cached,
    );
    await queryClient.invalidateQueries({ queryKey: queryKeys.liveStreams(orgId) });
  };
}

/** Creates a stream; resolves with it and its key, which the API shows only this once. */
export function useCreateLiveStream() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (body: CreateLiveStreamBody) => unwrap(await liveStreams.post(body)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.liveStreams(orgId) });
    },
    onError: reportFailure("Could not create the live stream"),
  });
}

/** Changes a stream's settings; mode, latency, DVR, recording and captions apply from the next session. */
export function useUpdateLiveStream(liveStreamId: string) {
  const store = useStoreStream();
  return useMutation({
    mutationFn: async (body: UpdateLiveStreamBody) => unwrap(await liveStreams({ id: liveStreamId }).patch(body)),
    onSuccess: async (stream) => {
      toast.success("Settings saved");
      await store(stream);
    },
    onError: reportFailure("Could not save the settings"),
  });
}

/** Replaces the stream key; resolves with the new one, shown only this once. */
export function useResetStreamKey(liveStreamId: string) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async () => unwrap(await liveStreams({ id: liveStreamId })["reset-stream-key"].post()),
    // Not written into the cache: the key stays with the caller, which shows it once.
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: liveStreamQueryOptions(orgId, liveStreamId).queryKey });
    },
    onError: reportFailure("Could not reset the stream key"),
  });
}

type StreamAction = "enable" | "disable" | "complete";

const ACTION_COPY = {
  enable: { done: "Live stream enabled", failed: "Could not enable the live stream" },
  disable: { done: "Live stream disabled", failed: "Could not disable the live stream" },
  complete: { done: "Session ended", failed: "Could not end the session" },
} as const satisfies Record<StreamAction, { done: string; failed: string }>;

async function runAction(liveStreamId: string, action: StreamAction) {
  const item = liveStreams({ id: liveStreamId });
  if (action === "enable") return unwrap(await item.enable.post());
  if (action === "disable") return unwrap(await item.disable.post());
  return unwrap(await item.complete.post());
}

/** Enable, disable, or end the current session now. */
export function useLiveStreamAction(liveStreamId: string, action: StreamAction) {
  const store = useStoreStream();
  return useMutation({
    mutationFn: () => runAction(liveStreamId, action),
    onSuccess: async (stream) => {
      toast.success(ACTION_COPY[action].done);
      await store(stream);
    },
    onError: reportFailure(ACTION_COPY[action].failed),
  });
}

export function useDeleteLiveStream(liveStreamId: string) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async () => unwrap(await liveStreams({ id: liveStreamId }).delete()),
    onSuccess: async () => {
      toast.success("Live stream deleted");
      queryClient.removeQueries({ queryKey: [...queryKeys.liveStreams(orgId), liveStreamId] });
      // Only the lists: asking the deleted stream again would answer "not found" on the page that is leaving.
      await Promise.all(
        ["list", "pages"].map((part) =>
          queryClient.invalidateQueries({ queryKey: [...queryKeys.liveStreams(orgId), part] }),
        ),
      );
    },
    onError: reportFailure("Could not delete the live stream"),
  });
}

/**
 * A short-lived publish token and where to send it: how the dashboard goes live over WebRTC (WHIP)
 * without the stream key. Asked for each time the user goes live, never cached.
 */
export function useCreatePublishToken(liveStreamId: string) {
  return useMutation({
    mutationFn: async () => unwrap(await liveStreams({ id: liveStreamId })["publish-token"].post({})),
    onError: reportFailure("Could not authorize going live"),
  });
}
