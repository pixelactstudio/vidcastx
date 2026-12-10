import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Globe, Lock, Pin, PinOff } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { VideoDetail, VideoInsights } from "#app/features/videos/types";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { usePinVideo } from "#app/features/videos/api/video-mutations";
import { insightsQueryOptions, videoQueryOptions } from "#app/features/videos/api/video-queries";
import { AiStatusCard } from "#app/features/videos/components/ai-status-card";
import { AudioTracksCard } from "#app/features/videos/components/audio-tracks-card";
import { CallsToActionCard } from "#app/features/videos/components/calls-to-action-card";
import { CaptionsCard } from "#app/features/videos/components/captions-card";
import { ClipCard } from "#app/features/videos/components/clip-card";
import { InsightsTabs } from "#app/features/videos/components/insights-tabs";
import { MediaCard } from "#app/features/videos/components/media-card";
import { PlaybackIdsCard } from "#app/features/videos/components/playback-ids-card";
import { ProcessingCard } from "#app/features/videos/components/processing-card";
import { ReplaceFileCard } from "#app/features/videos/components/replace-file-card";
import { ShareCard } from "#app/features/videos/components/share-card";
import { TrashVideoButton } from "#app/features/videos/components/trash-video-button";
import { BackToLibrary, TrashedBanner } from "#app/features/videos/components/trashed-banner";
import { VideoDetailsForm } from "#app/features/videos/components/video-details-form";
import { VideoInfoCard } from "#app/features/videos/components/video-info-card";
import { VideoPlayerPanel } from "#app/features/videos/components/video-player-panel";
import { VideoStatusBadge } from "#app/features/videos/components/video-status-badge";
import { ViewerAccessCard } from "#app/features/videos/components/viewer-access-card";
import { ApiError } from "#app/lib/api-error";
import { formatDuration, formatViews } from "#app/lib/format";

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-6 w-64" />
      <Skeleton className="aspect-video w-full max-w-3xl" />
      <Skeleton className="h-32 w-full max-w-3xl" />
    </div>
  );
}

/** Refreshes the AI outputs once processing finishes and the AI run can start. */
function useRefreshInsightsWhenReady(orgId: string, video: VideoDetail | undefined) {
  const queryClient = useQueryClient();
  const previous = useRef<string | undefined>(undefined);
  const status = video?.status;

  useEffect(() => {
    if (video && previous.current !== undefined && previous.current !== status && status === "ready") {
      void queryClient.invalidateQueries({ queryKey: insightsQueryOptions(orgId, video.id).queryKey });
    }
    previous.current = status;
  }, [orgId, queryClient, status, video]);
}

/** A caption translation is queued or running, so new tracks are on their way. */
function isTranslating(insights: VideoInsights | undefined): boolean {
  return (
    insights?.stages.some((s) => s.stage === "translate" && (s.status === "pending" || s.status === "processing")) ??
    false
  );
}

function VideoMeta({ video }: { video: VideoDetail }) {
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <VideoStatusBadge status={video.status} />
      <span className="inline-flex items-center gap-1">
        {video.visibility === "public" ? <Globe className="size-3.5" /> : <Lock className="size-3.5" />}
        {video.visibility === "public" ? "Public" : "Private"}
      </span>
      <span>{formatViews(video.views)}</span>
      {video.duration === null ? null : <span>{formatDuration(video.duration)}</span>}
      {video.resolution ? <span>{video.resolution}</span> : null}
      <span>
        Uploaded <LocalDate value={video.createdAt} />
      </span>
    </div>
  );
}

function PinButton({ video }: { video: VideoDetail }) {
  const pin = usePinVideo();
  return (
    <Button
      variant="outline"
      disabled={pin.isPending}
      onClick={() => {
        pin.mutate({ videoId: video.id, pinned: !video.pinned });
      }}
    >
      {video.pinned ? <PinOff /> : <Pin />}
      {video.pinned ? "Unpin" : "Pin"}
    </Button>
  );
}

interface VideoPageProps {
  videoId: string;
  startAt?: number;
  /** The Move button, supplied by the route (the folder picker lives in the library feature). */
  moveAction?: (video: VideoDetail) => ReactNode;
}

export function VideoPage({ videoId, startAt, moveAction }: VideoPageProps) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const router = useRouter();
  const playerHandle = useRef<VidcastxPlayerHandle>(null);
  const [currentTime, setCurrentTime] = useState(0);

  const video = useQuery(videoQueryOptions(orgId, videoId));
  const ready = video.data?.status === "ready" && !video.data.deletedAt;
  const insights = useQuery({ ...insightsQueryOptions(orgId, videoId), enabled: ready });
  useRefreshInsightsWhenReady(orgId, video.data);

  if (video.isPending) return <PageSkeleton />;
  if (video.isError) {
    const notFound = video.error instanceof ApiError && video.error.status === 404;
    return (
      <>
        <BackToLibrary folderId={null} />
        <ErrorState
          title={notFound ? "Video not found" : "Could not load the video"}
          error={video.error}
          onRetry={
            notFound
              ? undefined
              : () => {
                  void video.refetch();
                }
          }
        />
      </>
    );
  }

  const data = video.data;
  const seek = (seconds: number) => {
    playerHandle.current?.seekTo(seconds);
  };

  return (
    <div className="flex flex-col gap-4">
      <BackToLibrary folderId={data.folderId} />
      <div className="flex flex-col gap-2">
        <PageHeader
          title={data.title}
          actions={
            data.deletedAt || !canEdit ? null : (
              <>
                <PinButton video={data} />
                {moveAction?.(data)}
                {canManage ? (
                  <TrashVideoButton
                    videoId={data.id}
                    title={data.title}
                    onTrashed={() => {
                      router.history.push("/library");
                    }}
                  />
                ) : null}
              </>
            )
          }
        />
        <VideoMeta video={data} />
      </div>
      {data.deletedAt ? <TrashedBanner videoId={data.id} title={data.title} canManage={canManage} /> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {data.deletedAt ? null : (
            <VideoPlayerPanel
              video={data}
              handle={playerHandle}
              startAt={startAt}
              onTimeUpdate={(seconds) => {
                setCurrentTime(Math.floor(seconds));
              }}
            />
          )}
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              {canEdit ? (
                <VideoDetailsForm key={data.id} video={data} />
              ) : (
                <p className="text-muted-foreground text-sm whitespace-pre-wrap">
                  {data.description ?? "No description."}
                </p>
              )}
            </CardContent>
          </Card>
          {data.deletedAt ? null : <MediaCard video={data} canManage={canManage} />}
          {ready ? (
            <AudioTracksCard videoId={data.id} canManage={canManage} canAddTracks={data.hasVideo && !data.encrypted} />
          ) : null}
          {ready && canManage && !data.sourceDeletedAt ? <ClipCard videoId={data.id} duration={data.duration} /> : null}
          {canManage && !data.deletedAt && (data.status === "ready" || data.status === "failed") ? (
            <ReplaceFileCard video={data} />
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {data.status === "ready" || data.deletedAt ? null : (
            <ProcessingCard
              videoId={data.id}
              status={data.status}
              failureReason={data.failureReason}
              progress={data.progress}
              canRetry={canManage}
            />
          )}
          <Card>
            <CardContent>
              <InsightsTabs
                videoId={data.id}
                ready={ready}
                insights={insights}
                currentTime={currentTime}
                onSeek={seek}
              />
            </CardContent>
          </Card>

          {ready && insights.data ? (
            <AiStatusCard videoId={data.id} videoStatus={data.status} insights={insights.data} canManage={canManage} />
          ) : null}
          {data.deletedAt ? null : (
            <CaptionsCard
              orgId={orgId}
              videoId={data.id}
              canManage={canManage}
              translating={isTranslating(insights.data)}
            />
          )}
          <ShareCard video={data} />
          {data.deletedAt ? null : (
            <>
              <PlaybackIdsCard videoId={data.id} canManage={canManage} />
              <ViewerAccessCard
                orgId={orgId}
                videoId={data.id}
                isPrivate={data.visibility !== "public"}
                canManage={canManage}
              />
              <CallsToActionCard orgId={orgId} videoId={data.id} canManage={canManage} />
            </>
          )}
          <VideoInfoCard video={data} canManage={canManage} />
        </div>
      </div>
    </div>
  );
}
