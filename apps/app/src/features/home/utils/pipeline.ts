import type { VideoStatus } from "#app/features/videos";

interface PipelineVideo {
  status: VideoStatus;
}

const ORDER: Record<VideoStatus, number> = {
  processing: 0,
  dispatched: 1,
  failed: 2,
  queued: 3,
  uploaded: 3,
  ready: 4,
  draft: 5,
};

/** The videos worth watching right now: running first, then failed and waiting ones, then the latest to finish. */
export function pipelineOf<T extends PipelineVideo>(videos: readonly T[], limit: number): T[] {
  return videos
    .filter((video) => video.status !== "draft")
    .toSorted((a, b) => ORDER[a.status] - ORDER[b.status])
    .slice(0, limit);
}

const PIPELINE_STEP: Record<VideoStatus, string> = {
  draft: "Uploading",
  uploaded: "Waiting for a transcoder",
  queued: "Waiting for a transcoder",
  dispatched: "Starting",
  processing: "Transcoding",
  ready: "Ready to play",
  failed: "The transcode failed",
};

interface TranscodingVideo extends PipelineVideo {
  transcode?: { renditions: { name: string; progress: number }[] } | null;
}

/** What the server is doing with a video, for the line under its title: names the rendition being encoded. */
export function pipelineStep(video: TranscodingVideo): string {
  const step = PIPELINE_STEP[video.status];
  if (video.status !== "processing") return step;
  const running = video.transcode?.renditions.find((rendition) => rendition.progress < 100);
  return running ? `${step} · ${running.name}` : step;
}
