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
  externalId?: string | null;
  passthrough?: string | null;
}

/** `POST /v1/videos` with `input.url`: the API fetches the file itself. */
export interface ImportVideoBody {
  input: { url: string };
  title?: string;
  folderId?: string;
  visibility: "private" | "public";
  description?: string;
  externalId?: string;
  passthrough?: string;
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

/** Creates a video from a public link; resolves with the new video, which the API then fetches and processes. */
export function useImportVideo() {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (body: ImportVideoBody) => unwrap(await api.api.v1.videos.post(body)).data,
    onSuccess: invalidate,
    onError: reportFailure("Could not import the video"),
  });
}

/** Pins any video to the top of its folder, or unpins it. */
export function usePinVideo() {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (input: { videoId: string; pinned: boolean }) =>
      unwrap(await api.api.v1.videos({ id: input.videoId }).patch({ pinned: input.pinned })),
    // The API answers with a status, not the video: the toast follows what was asked.
    onSuccess: async (_result, input) => {
      toast.success(input.pinned ? "Pinned to the top" : "Unpinned");
      await invalidate();
    },
    onError: reportFailure("Could not change the pin"),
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

/** Queues a failed video for transcoding again, from the source file its upload kept. */
export function useRetryVideo(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).retry.post()),
    onSuccess: async () => {
      toast.success("Video queued again");
      await invalidate();
    },
    onError: reportFailure("Could not retry the video"),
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

/** Mints a playback token for a private video, to share a link that works until it expires. */
export function useCreateShareToken(videoId: string) {
  return useMutation({
    mutationFn: async (ttlSeconds: number) =>
      unwrap(await api.api.v1.videos({ id: videoId })["playback-token"].post({ ttlSeconds })),
    onError: reportFailure("Could not create the link"),
  });
}

/** Queues a scrub-preview storyboard for a video transcoded before storyboards existed. */
export function useGenerateStoryboard(videoId: string) {
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).storyboard.post()),
    onSuccess: () => {
      toast.success("Storyboard queued. The video keeps playing meanwhile.");
    },
    onError: reportFailure("Could not queue the storyboard"),
  });
}
