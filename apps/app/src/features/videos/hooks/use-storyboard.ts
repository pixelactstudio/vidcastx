import { useQuery } from "@tanstack/react-query";

import type { VideoDetail } from "#app/features/videos/types";
import { useActiveOrg } from "#app/features/organizations";
import { playbackTokenQueryOptions, storyboardQueryOptions } from "#app/features/videos/api/video-queries";

/** The video's preview frames, in order: undefined while loading, empty for a video without a storyboard. */
export function useStoryboard(video: VideoDetail) {
  const { id: orgId } = useActiveOrg();
  const available = video.status === "ready" && video.hasVideo && !video.deletedAt && !video.takenDownAt;
  const signed = video.playbackPolicy === "signed";
  const token = useQuery(playbackTokenQueryOptions(orgId, video.id, available && signed));
  const enabled = available && (!signed || token.data !== undefined);
  return useQuery(storyboardQueryOptions(orgId, video, token.data?.token, enabled)).data;
}
