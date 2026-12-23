import type { Treaty } from "@elysiajs/eden";
import type { InfiniteData, QueryKey } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { VideoViewerSettingsPatch } from "#app/features/videos/types";
import type { ListedVideoPatch } from "#app/lib/library-cache";
import { useActiveOrg } from "#app/features/organizations";
import { viewerSettingsQueryOptions } from "#app/features/videos/api/video-queries";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { patchListedVideo } from "#app/lib/library-cache";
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
  tags?: string[];
  metadata?: Record<string, string>;
  audioDescription?: "included" | "not_needed" | null;
  scheduledAt?: Date | null;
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
export function useInvalidateVideos() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.videos(orgId) }),
    ]);
  };
}

/**
 * Shows a pin, move or visibility change in every cached folder listing at once (WEB-36). Returns the
 * listings as they were, for `rollback` when the API refuses.
 */
function useOptimisticListing() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  const browseKey = [...queryKeys.library(orgId), "browse"] as const;
  return {
    apply: async (videoId: string, patch: ListedVideoPatch): Promise<ListingSnapshot> => {
      await queryClient.cancelQueries({ queryKey: browseKey });
      const previous = queryClient.getQueriesData<BrowseData>({ queryKey: browseKey });
      queryClient.setQueriesData<BrowseData>({ queryKey: browseKey }, (listing) =>
        listing ? patchListedVideo(listing, videoId, patch) : listing,
      );
      return previous;
    },
    rollback: (previous: ListingSnapshot | undefined) => {
      for (const [key, data] of previous ?? []) queryClient.setQueryData(key, data);
    },
  };
}

/** What the library keeps of a folder: the pages loaded so far. */
type BrowseData = InfiniteData<Treaty.Data<typeof api.api.v1.folders.browse.get>>;
type ListingSnapshot = [QueryKey, BrowseData | undefined][];

export function reportFailure(message: string, retry?: () => void) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), {
      duration: Infinity,
      ...(retry ? { action: { label: "Try again", onClick: retry } } : {}),
    });
  };
}

export function useUpdateVideo(videoId: string) {
  const invalidate = useInvalidateVideos();
  const listing = useOptimisticListing();
  const report = reportFailure("Could not save the video");
  return useMutation({
    mutationFn: async (patch: VideoPatch) => unwrap(await api.api.v1.videos({ id: videoId }).patch(patch)),
    onMutate: async (patch) => listing.apply(videoId, listedFields(patch)),
    onSuccess: invalidate,
    onError: (error, _patch, previous) => {
      listing.rollback(previous);
      report(error);
    },
  });
}

/** The part of a video patch a folder listing shows. */
function listedFields(patch: VideoPatch): ListedVideoPatch {
  const fields: ListedVideoPatch = {};
  if (patch.pinned !== undefined) fields.pinned = patch.pinned;
  if (patch.visibility !== undefined) fields.visibility = patch.visibility;
  if (patch.folderId !== undefined) fields.folderId = patch.folderId;
  return fields;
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
  const listing = useOptimisticListing();
  const report = reportFailure("Could not change the pin");
  return useMutation({
    mutationFn: async (input: { videoId: string; pinned: boolean }) =>
      unwrap(await api.api.v1.videos({ id: input.videoId }).patch({ pinned: input.pinned })),
    onMutate: async (input) => listing.apply(input.videoId, { pinned: input.pinned }),
    // The API answers with a status, not the video: the toast follows what was asked.
    onSuccess: (_result, input) => {
      toast.success(input.pinned ? "Pinned to the top" : "Unpinned");
    },
    onError: (error, _input, previous) => {
      listing.rollback(previous);
      report(error);
    },
    // The listing already shows the change; refresh in the background without holding the mutation.
    onSettled: () => {
      void invalidate();
    },
  });
}

/** Moves any video, not just the one on screen (the library calls this per card). */
export function useMoveVideo() {
  const invalidate = useInvalidateVideos();
  const listing = useOptimisticListing();
  const report = reportFailure("Could not move the video");
  return useMutation({
    mutationFn: async (input: { videoId: string; folderId: string | null }) =>
      unwrap(await api.api.v1.videos({ id: input.videoId }).patch({ folderId: input.folderId })),
    onMutate: async (input) => listing.apply(input.videoId, { folderId: input.folderId }),
    onSuccess: () => {
      toast.success("Video moved");
    },
    onError: (error, _input, previous) => {
      listing.rollback(previous);
      report(error);
    },
    // Folder counts and the destination listing come from the refetch, in the background.
    onSettled: () => {
      void invalidate();
    },
  });
}

export function useTrashVideo() {
  const invalidate = useInvalidateVideos();
  const { mutate: restore } = useRestoreVideo();
  return useMutation({
    mutationFn: async (videoId: string) => unwrap(await api.api.v1.videos({ id: videoId }).delete()),
    onSuccess: async (_result, videoId) => {
      toast.success("Moved to trash", {
        action: {
          label: "Restore",
          onClick: () => {
            restore(videoId);
          },
        },
      });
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
    mutationFn: async (body: { language: string; label?: string; vtt?: string; srt?: string }) =>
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

/** What `PATCH /v1/videos/:id/captions/:language` changes. */
export interface CaptionSettingsPatch {
  default?: boolean;
  forced?: boolean;
  kind?: "subtitles" | "captions";
  reviewed?: boolean;
}

/** Makes a track the default, forced, or closed captions (SDH) (CFGO-05). */
export function useUpdateCaptionSettings(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (input: { language: string; patch: CaptionSettingsPatch }) =>
      unwrap(await api.api.v1.videos({ id: videoId }).captions({ language: input.language }).patch(input.patch)),
    onSuccess: async (track) => {
      toast.success(`${track.label} captions updated`);
      await invalidate();
    },
    onError: reportFailure("Could not update the caption track"),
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

/** What a new share link is: who it is for, how long it plays and, optionally, which playback ID it is for. */
export interface ShareLinkInput {
  label?: string;
  ttlSeconds: number;
  playbackId?: string;
}

/** Refresh one video's list under `part` (`share-links`, `playback-ids`). */
function useInvalidateVideoPart(videoId: string, part: "share-links" | "playback-ids" | "audio-tracks") {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: [...queryKeys.videos(orgId), videoId, part] });
  };
}

/** Creates a signed share link of a private video; resolves with its token, which the API shows only this once. */
export function useCreateShareLink(videoId: string) {
  const invalidate = useInvalidateVideoPart(videoId, "share-links");
  return useMutation({
    mutationFn: async (input: ShareLinkInput) =>
      unwrap(await api.api.v1.videos({ id: videoId })["share-links"].post(input)),
    onSuccess: invalidate,
    onError: reportFailure("Could not create the link"),
  });
}

/** Revokes one share link (`linkId`), or every link of the video (`null`). */
export function useRevokeShareLinks(videoId: string) {
  const invalidate = useInvalidateVideoPart(videoId, "share-links");
  return useMutation({
    mutationFn: async (linkId: string | null) => {
      const links = api.api.v1.videos({ id: videoId })["share-links"];
      if (linkId === null) return unwrap(await links.delete());
      return unwrap(await links({ linkId }).delete());
    },
    onSuccess: async (result) => {
      toast.success(result.revoked === 1 ? "Link revoked" : `${String(result.revoked)} links revoked`);
      await invalidate();
    },
    onError: reportFailure("Could not revoke the link"),
  });
}

export function useCreatePlaybackId(videoId: string) {
  const invalidate = useInvalidateVideoPart(videoId, "playback-ids");
  return useMutation({
    mutationFn: async (input: { policy: "public" | "signed"; label?: string }) =>
      unwrap(await api.api.v1.videos({ id: videoId })["playback-ids"].post(input)),
    onSuccess: async () => {
      toast.success("Playback ID added");
      await invalidate();
    },
    onError: reportFailure("Could not add the playback ID"),
  });
}

export function useRevokePlaybackId(videoId: string) {
  const invalidate = useInvalidateVideoPart(videoId, "playback-ids");
  return useMutation({
    mutationFn: async (playbackId: string) =>
      unwrap(await api.api.v1.videos({ id: videoId })["playback-ids"]({ playbackId }).delete()),
    onSuccess: async () => {
      toast.success("Playback ID revoked");
      await invalidate();
    },
    onError: reportFailure("Could not revoke the playback ID"),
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

/** The media settings `PATCH /v1/videos/:id` takes; each applies to the next transcode or replacement. */
export interface MediaSettingsPatch {
  mp4Support?: "none" | "capped-1080p" | "video-only" | "audio-only" | null;
  encodingPreset?: "economy" | "standard" | "high" | null;
  maxResolution?: 720 | 1080 | 1440 | 2160 | null;
  posterTime?: number | null;
}

/** Saves a video's downloads, tallest rendition and poster time (MKT-07, MKT-08). */
export function useUpdateMediaSettings(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (patch: MediaSettingsPatch) => unwrap(await api.api.v1.videos({ id: videoId }).patch(patch)),
    onSuccess: async () => {
      toast.success("Settings saved");
      await invalidate();
    },
    onError: reportFailure("Could not save the media settings"),
  });
}

/** What a clip is: a part of a ready video, in seconds (MKT-28). */
export interface ClipInput {
  videoId: string;
  start: number;
  end: number;
  title?: string;
}

/** Makes a new video from part of a ready one; resolves with the new video, queued. */
export function useCreateClip() {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async ({ videoId, start, end, title }: ClipInput) =>
      unwrap(await api.api.v1.videos.post({ input: { videoId, start, end }, ...(title ? { title } : {}) })).data,
    onSuccess: invalidate,
    onError: reportFailure("Could not create the clip"),
  });
}

/** Roles an uploaded audio track can have. */
export type UploadedAudioRole = "alternate" | "description" | "dub" | "commentary";

/** An audio file to add to a video, and how the player's audio menu shows it. */
export interface AudioTrackInput {
  file: File;
  name?: string;
  language?: string;
  role: UploadedAudioRole;
}

/** The content type the API accepts for an audio file: its own when it says audio or video. */
function audioContentType(file: File): string {
  return /^(audio|video)\/[\w.+-]+$/.test(file.type) ? file.type : "application/octet-stream";
}

/**
 * Adds an uploaded audio track (MKT-09): creates it, sends the file to the presigned storage
 * URL the API returns (storage, not the API, so not through the typed client), then completes it.
 */
export function useAddAudioTrack(videoId: string) {
  const invalidate = useInvalidateVideoPart(videoId, "audio-tracks");
  return useMutation({
    mutationFn: async ({ file, name, language, role }: AudioTrackInput) => {
      const tracks = api.api.v1.videos({ id: videoId })["audio-tracks"];
      const created = unwrap(
        await tracks.post({
          filename: file.name,
          contentType: audioContentType(file),
          size: file.size,
          role,
          ...(name ? { name } : {}),
          ...(language ? { language } : {}),
        }),
      );
      const upload = await fetch(created.upload.url, { method: "PUT", headers: created.upload.headers, body: file });
      if (!upload.ok) throw new Error(`The file upload failed (${String(upload.status)})`);
      unwrap(await tracks({ trackId: created.audioTrack.id }).complete.post());
      return created.audioTrack;
    },
    onSuccess: async (track) => {
      toast.success(`${track.name} uploaded; it shows in the player once it is ready`);
      await invalidate();
    },
    onError: async (error: unknown) => {
      reportFailure("Could not add the audio track")(error);
      await invalidate();
    },
  });
}

/** What `PATCH /v1/videos/:id/audio-tracks/:trackId` changes. */
export interface AudioTrackPatch {
  name?: string;
  isDefault?: boolean;
}

export function useUpdateAudioTrack(videoId: string) {
  const invalidate = useInvalidateVideoPart(videoId, "audio-tracks");
  return useMutation({
    mutationFn: async (input: { trackId: string; patch: AudioTrackPatch }) =>
      unwrap(await api.api.v1.videos({ id: videoId })["audio-tracks"]({ trackId: input.trackId }).patch(input.patch)),
    onSuccess: async () => {
      toast.success("Audio track updated");
      await invalidate();
    },
    onError: reportFailure("Could not update the audio track"),
  });
}

export function useDeleteAudioTrack(videoId: string) {
  const invalidate = useInvalidateVideoPart(videoId, "audio-tracks");
  return useMutation({
    mutationFn: async (trackId: string) =>
      unwrap(await api.api.v1.videos({ id: videoId })["audio-tracks"]({ trackId }).delete()),
    onSuccess: async () => {
      toast.success("Audio track deleted");
      await invalidate();
    },
    onError: reportFailure("Could not delete the audio track"),
  });
}

/** Discards a pending file replacement; the video keeps its current file (MKT-44). */
export function useCancelReplacement(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).replacement.delete()),
    onSuccess: async () => {
      toast.success("Replacement cancelled");
      await invalidate();
    },
    onError: reportFailure("Could not cancel the replacement"),
  });
}

/** Saves the caption editor's cues: the track becomes an uploaded, reviewed one. */
export function useSaveCaptionCues(videoId: string) {
  const invalidate = useInvalidateVideos();
  const mutation = useMutation({
    mutationFn: async (input: {
      language: string;
      cues: { start: number; end: number; text: string; settings?: string }[];
    }) =>
      unwrap(
        await api.api.v1.videos({ id: videoId }).captions({ language: input.language }).cues.put({ cues: input.cues }),
      ),
    onSuccess: async () => {
      toast.success("Captions saved");
      await invalidate();
    },
    onError: (error, input) => {
      reportFailure("Could not save the captions", () => {
        mutation.mutate(input);
      })(error);
    },
  });
  return mutation;
}

/** Downloads a caption track as a WebVTT or SRT file. */
export function useDownloadCaptions(videoId: string) {
  return useMutation({
    mutationFn: async (input: { language: string; format: "vtt" | "srt" }) => {
      const text = unwrap(
        await api.api.v1
          .videos({ id: videoId })
          .captions({ language: input.language })
          .file.get({ query: { format: input.format } }),
      );
      const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${videoId}.${input.language}.${input.format}`;
      link.click();
      URL.revokeObjectURL(url);
    },
    onError: reportFailure("Could not download the captions"),
  });
}

/** Asks for review, approves, sends back or comments (MKT-19). */
export function useReviewStep(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (input: { action: "request" | "approve" | "request_changes" | "comment"; comment?: string }) =>
      unwrap(await api.api.v1.videos({ id: videoId }).review.post(input)),
    onSuccess: invalidate,
    onError: reportFailure("Could not update the review"),
  });
}

/** Takes a video down (it stops playing everywhere) or reinstates it (MKT-36). */
export function useTakedown(videoId: string) {
  const invalidate = useInvalidateVideos();
  return useMutation({
    mutationFn: async (input: { action: "takedown"; reason: string } | { action: "reinstate" }) =>
      input.action === "takedown"
        ? unwrap(await api.api.v1.videos({ id: videoId }).takedown.post({ reason: input.reason }))
        : unwrap(await api.api.v1.videos({ id: videoId }).reinstate.post()),
    onSuccess: async (_result, input) => {
      toast.success(input.action === "takedown" ? "Video taken down" : "Video reinstated");
      await invalidate();
    },
    onError: reportFailure("Could not change the takedown"),
  });
}

/** Saves part of a video's viewer settings; the cache takes the API's answer. */
export function useUpdateViewerSettings(videoId: string, successMessage = "Viewer settings saved") {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (patch: VideoViewerSettingsPatch) =>
      unwrap(await api.api.v1.videos({ id: videoId })["viewer-settings"].patch(patch)),
    onSuccess: (settings) => {
      queryClient.setQueryData(viewerSettingsQueryOptions(orgId, videoId).queryKey, settings);
      toast.success(successMessage);
    },
    onError: reportFailure("Could not save the viewer settings"),
  });
}
