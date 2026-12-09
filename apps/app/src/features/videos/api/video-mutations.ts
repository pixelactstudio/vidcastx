import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** Fields `PATCH /v1/videos/:id` accepts that the UI edits. */
export interface VideoPatch {
  title?: string;
  description?: string | null;
  visibility?: "private" | "public";
  folderId?: string | null;
  pinned?: boolean;
}

/** Refresh everything that shows videos: the library, the trash and single-video reads. */
function useInvalidateVideos() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.videos(orgId) }),
    ]);
  };
}

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message));
  };
}

export function useUpdateVideo(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (patch: VideoPatch) => unwrap(await api.api.v1.videos({ id: videoId }).patch(patch)),
    onSuccess: invalidate,
    onError: reportFailure("Could not save the video"),
  });
}

/** Moves any video, not just the one on screen (the library calls this per card). */
export function useMoveVideo() {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (input: { videoId: string; folderId: string | null }) =>
      unwrap(await api.api.v1.videos({ id: input.videoId }).patch({ folderId: input.folderId })),
    onSuccess: async () => {
      toast.success("Video moved");
      await invalidate();
    },
    onError: reportFailure("Could not move the video"),
  });
}

export function useTrashVideo() {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (videoId: string) => unwrap(await api.api.v1.videos({ id: videoId }).delete()),
    onSuccess: async () => {
      toast.success("Moved to the trash");
      await invalidate();
    },
    onError: reportFailure("Could not move the video to the trash"),
  });
}

export function useRestoreVideo() {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (videoId: string) => unwrap(await api.api.v1.videos({ id: videoId }).restore.post()),
    onSuccess: async () => {
      toast.success("Video restored");
      await invalidate();
    },
    onError: reportFailure("Could not restore the video"),
  });
}

export function useDeleteVideoPermanently() {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (videoId: string) => unwrap(await api.api.v1.videos({ id: videoId }).permanent.delete()),
    onSuccess: async () => {
      toast.success("Video deleted permanently");
      await invalidate();
    },
    onError: reportFailure("Could not delete the video"),
  });
}

export function useRerunAi(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).ai.rerun.post()),
    onSuccess: async () => {
      toast.success("AI processing queued");
      await invalidate();
    },
    onError: reportFailure("Could not start AI processing"),
  });
}

/** Adds or replaces the video's caption track in a language. */
export function useUploadCaptions(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (body: { language: string; label?: string; vtt: string }) =>
      unwrap(await api.api.v1.videos({ id: videoId }).captions.post(body)),
    onSuccess: async (track) => {
      toast.success(`${track.label} captions saved`);
      await invalidate();
    },
    onError: reportFailure("Could not upload the captions"),
  });
}

/** Queues AI translations of the video's captions; each language becomes a track when it is done. */
export function useTranslateCaptions(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (languages: string[]) =>
      unwrap(await api.api.v1.videos({ id: videoId }).captions.translate.post({ languages })),
    onSuccess: async ({ languages }) => {
      toast.success(`Translating into ${languages.join(", ")}`);
      await invalidate();
    },
    onError: reportFailure("Could not start the translation"),
  });
}

export function useDeleteCaptions(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (language: string) =>
      unwrap(await api.api.v1.videos({ id: videoId }).captions({ language }).delete()),
    onSuccess: async () => {
      toast.success("Caption track deleted");
      await invalidate();
    },
    onError: reportFailure("Could not delete the caption track"),
  });
}
