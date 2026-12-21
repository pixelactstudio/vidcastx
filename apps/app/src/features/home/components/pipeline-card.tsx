import { Link } from "@tanstack/react-router";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import type { VideoStatus } from "#app/features/videos";
import { pipelineOf, pipelineStep } from "#app/features/home/utils/pipeline";
import { VideoStatusBadge } from "#app/features/videos";

interface PipelineVideo {
  id: string;
  title: string;
  status: VideoStatus;
  failureReason: string | null;
  transcode?: { renditions: { name: string; progress: number }[] } | null;
}

const ROWS = 4;

/** What the transcoder is working on, what failed and what just finished. */
export function PipelineCard({ videos }: { videos: readonly PipelineVideo[] }) {
  const rows = pipelineOf(videos, ROWS);
  if (rows.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pipeline</CardTitle>
        <CardDescription>Uploads and transcodes</CardDescription>
      </CardHeader>
      <CardContent>
        <ul aria-label="Pipeline" className="-my-2 flex flex-col">
          {rows.map((video) => (
            <li key={video.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <Link
                  to="/videos/$videoId"
                  params={{ videoId: video.id }}
                  className="block truncate text-sm font-medium hover:underline"
                >
                  {video.title}
                </Link>
                <p
                  className={
                    video.status === "failed"
                      ? "text-destructive truncate text-xs"
                      : "text-muted-foreground truncate text-xs"
                  }
                >
                  {video.failureReason ?? pipelineStep(video)}
                </p>
              </div>
              <VideoStatusBadge status={video.status} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
