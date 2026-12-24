import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { useInvalidateVideos } from "#app/features/videos/api/video-mutations";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { reportFailure } from "#app/lib/error-notice";

/** A chapter as the editor sends it: where it starts, in seconds, and its name. */
export interface ChapterInput {
  start: number;
  title: string;
}

/** Replaces the video's chapters. Re-running the AI writes new ones over them. */
export function useSaveChapters(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (chapters: ChapterInput[]) =>
      unwrap(await api.api.v1.videos({ id: videoId }).chapters.put({ chapters })),
    onSuccess: async () => {
      toast.success("Chapters saved");
      await invalidate();
    },
    onError: reportFailure("Could not save the chapters"),
  });
}

export function useSaveSummary(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (summary: { short: string; text: string; keyPoints: string[] }) =>
      unwrap(await api.api.v1.videos({ id: videoId }).summary.put(summary)),
    onSuccess: async () => {
      toast.success("Summary saved");
      await invalidate();
    },
    onError: reportFailure("Could not save the summary"),
  });
}

/** Uses an uploaded image as the poster (`File`), or goes back to a frame of the video (`null`). */
export function useSetPoster(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (image: File | null) => {
      const poster = api.api.v1.videos({ id: videoId }).poster;
      return image === null ? unwrap(await poster.delete()) : unwrap(await poster.post({ image }));
    },
    onSuccess: async (_result, image) => {
      toast.success(image === null ? "Poster removed" : "Poster saved");
      await invalidate();
    },
    onError: reportFailure("Could not change the poster"),
  });
}

/** Whether to email the person asking once the video plays. */
export function useNotifyWhenReady(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (enabled: boolean) =>
      unwrap(await api.api.v1.videos({ id: videoId })["ready-notification"].put({ enabled })),
    onSuccess: invalidate,
    onError: reportFailure("Could not change the notification"),
  });
}
