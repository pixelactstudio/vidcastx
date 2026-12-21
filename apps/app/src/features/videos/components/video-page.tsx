import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Folder } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldTitle } from "@vidcastx/ui/components/field";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { VideoDetail, VideoInsights } from "#app/features/videos/types";
import type { VideoTab } from "#app/features/videos/utils/video-tabs";
import { ErrorState } from "#app/components/error-state";
import { VideoAnalytics } from "#app/features/analytics";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { captionsQueryOptions, insightsQueryOptions, videoQueryOptions } from "#app/features/videos/api/video-queries";
import { AiStatusCard } from "#app/features/videos/components/ai-status-card";
import { AudioTracksCard } from "#app/features/videos/components/audio-tracks-card";
import { CaptionEditor } from "#app/features/videos/components/caption-editor";
import { CaptionsCard } from "#app/features/videos/components/captions-card";
import { ClipCard } from "#app/features/videos/components/clip-card";
import { DangerZone } from "#app/features/videos/components/danger-zone";
import { InsightsCard } from "#app/features/videos/components/insights-card";
import { MediaCard } from "#app/features/videos/components/media-card";
import { PosterCard } from "#app/features/videos/components/poster-card";
import { JobLogButton, ReadySoonCard, RenditionProgress } from "#app/features/videos/components/processing-details";
import { ReplaceFileCard } from "#app/features/videos/components/replace-file-card";
import { ReviewCard } from "#app/features/videos/components/review-card";
import { SharingTab } from "#app/features/videos/components/sharing-tab";
import { ScheduledBanner, TakenDownBanner, TrashedBanner } from "#app/features/videos/components/video-banners";
import { VideoDetailsForm } from "#app/features/videos/components/video-details-form";
import { VideoHeader } from "#app/features/videos/components/video-header";
import { VideoInfoCard } from "#app/features/videos/components/video-info-card";
import { VideoPlayerPanel } from "#app/features/videos/components/video-player-panel";
import { VideoPublishingForm } from "#app/features/videos/components/video-publishing-form";
import { isInFlight } from "#app/features/videos/utils/video-status";
import { VIDEO_TAB_LABELS, videoTabs } from "#app/features/videos/utils/video-tabs";
import { ApiError } from "#app/lib/api-error";
import { folderQueryOptions } from "#app/lib/folder-query";
import { usePageCrumbs } from "#app/lib/page-crumbs";

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-14 w-96 max-w-full" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <Skeleton className="aspect-video w-full rounded-lg" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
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

/** The folder a video is in, by name; the library's root has none. */
function useFolderName(video: VideoDetail | undefined): string | null {
  const { id: orgId } = useActiveOrg();
  const folderId = video?.folderId ?? null;
  const folder = useQuery(folderQueryOptions(orgId, folderId ?? "", folderId !== null));
  return folderId === null ? null : (folder.data?.name ?? null);
}

function FolderField({ name, onMove }: { name: string; onMove?: () => void }) {
  return (
    <Field>
      <FieldTitle>Folder</FieldTitle>
      {onMove ? (
        <Button
          type="button"
          variant="outline"
          className="justify-start font-medium"
          aria-label={`Folder: ${name}. Move the video`}
          onClick={onMove}
        >
          <Folder />
          <span className="min-w-0 flex-1 truncate text-left">{name}</span>
          <ChevronDown />
        </Button>
      ) : (
        <span className="flex items-center gap-2 text-sm">
          <Folder aria-hidden className="text-quaternary size-4" />
          {name}
        </span>
      )}
    </Field>
  );
}

/** The details as someone who cannot change them reads them. */
function ReadOnlyDetails({ video, folder }: { video: VideoDetail; folder: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <Field>
          <FieldTitle>Description</FieldTitle>
          <p className="text-muted-foreground whitespace-pre-wrap">{video.description ?? "No description."}</p>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldTitle>Tags</FieldTitle>
            <div className="flex flex-wrap gap-1.5">
              {video.tags.length === 0 ? <span className="text-muted-foreground">None</span> : null}
              {video.tags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
          </Field>
          {folder}
        </div>
      </CardContent>
    </Card>
  );
}

const COLUMNS = "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]";
const COLUMN = "flex min-w-0 flex-col gap-6";

interface VideoPageSlots {
  /** The folder dialog, supplied by the route (it lives in the library feature). */
  moveDialog: (video: VideoDetail, open: boolean, onOpenChange: (open: boolean) => void) => ReactNode;
  /** The playlists submenu, supplied by the route (it lives in the playlists feature). */
  playlists: (video: VideoDetail) => ReactNode;
}

interface VideoPageProps extends VideoPageSlots {
  videoId: string;
  startAt?: number;
  tab: VideoTab;
  onTabChange: (tab: VideoTab) => void;
}

export function VideoPage({ videoId, ...props }: VideoPageProps) {
  const { id: orgId } = useActiveOrg();
  const video = useQuery(videoQueryOptions(orgId, videoId));
  const folderName = useFolderName(video.data);
  const folderId = video.data?.folderId;
  usePageCrumbs(
    video.data
      ? [
          { label: "Library", to: "/library" },
          ...(folderId && folderName ? [{ label: folderName, to: "/library" as const, folder: folderId }] : []),
          { label: video.data.title },
        ]
      : null,
  );
  useRefreshInsightsWhenReady(orgId, video.data);

  if (video.isPending) return <PageSkeleton />;
  if (video.isError) {
    const notFound = video.error instanceof ApiError && video.error.status === 404;
    return (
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
    );
  }
  return <LoadedVideoPage video={video.data} folderName={folderName ?? "Library"} {...props} />;
}

interface LoadedVideoPageProps extends Omit<VideoPageProps, "videoId"> {
  video: VideoDetail;
  folderName: string;
}

function LoadedVideoPage({
  video,
  folderName,
  startAt,
  tab: wanted,
  onTabChange,
  moveDialog,
  playlists,
}: LoadedVideoPageProps) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const playerHandle = useRef<VidcastxPlayerHandle>(null);
  const [time, setTime] = useState(startAt ?? 0);
  const [moving, setMoving] = useState(false);
  const [captionLanguage, setCaptionLanguage] = useState<string | null>(null);

  const ready = video.status === "ready" && !video.deletedAt && !video.takenDownAt;
  const insights = useQuery({ ...insightsQueryOptions(orgId, video.id), enabled: ready });
  const translating = isTranslating(insights.data);
  const captions = useQuery(captionsQueryOptions(orgId, video.id, translating));
  const tracks = captions.data?.captions ?? [];
  const language =
    captionLanguage ?? tracks.find((track) => track.default)?.language ?? tracks[0]?.language ?? null;

  const tabs = videoTabs(canEdit);
  const tab = tabs.includes(wanted) ? wanted : "overview";
  const editable = canEdit && !video.deletedAt;
  const seconds = Math.floor(time);
  const seek = (to: number) => {
    playerHandle.current?.seekTo(to);
  };
  const folder = (
    <FolderField
      name={folderName}
      onMove={
        editable
          ? () => {
              setMoving(true);
            }
          : undefined
      }
    />
  );

  return (
    <div className="flex flex-col gap-6">
      {video.deletedAt ? <TrashedBanner video={video} deletedAt={video.deletedAt} canManage={canManage} /> : null}
      {video.takenDownAt && !video.deletedAt ? <TakenDownBanner video={video} canManage={canManage} /> : null}
      <VideoHeader
        video={video}
        canEdit={canEdit}
        canManage={canManage}
        playlists={playlists(video)}
        onMove={() => {
          setMoving(true);
        }}
        onShare={() => {
          onTabChange("sharing");
        }}
      />
      {moveDialog(video, moving, setMoving)}

      <Tabs
        value={tab}
        className="gap-6"
        onValueChange={(next) => {
          const chosen = tabs.find((item) => item === next);
          if (chosen) onTabChange(chosen);
        }}
      >
        <TabsList variant="line" aria-label="Video" className="w-full justify-start overflow-x-auto overflow-y-hidden">
          {tabs.map((item) => (
            <TabsTrigger key={item} value={item} className="flex-none">
              {VIDEO_TAB_LABELS[item]}
              {item === "captions" && tracks.length > 0 ? <Badge variant="outline">{tracks.length}</Badge> : null}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* One panel for whichever tab is on, so the player keeps playing between Overview and Captions & audio. */}
        <TabsContent value={tab}>
          {tab === "overview" || tab === "captions" ? (
            <div className={COLUMNS}>
              <div className={COLUMN}>
                {tab === "overview" && video.scheduledAt && editable ? (
                  <ScheduledBanner video={video} scheduledAt={video.scheduledAt} canEdit={canEdit} />
                ) : null}
                <div className="flex flex-col gap-3">
                  <VideoPlayerPanel
                    video={video}
                    handle={playerHandle}
                    startAt={startAt}
                    canManage={canManage}
                    onTimeUpdate={setTime}
                  />
                  {video.transcode ? <RenditionProgress transcode={video.transcode} /> : null}
                  {isInFlight(video.status) || video.status === "failed" ? <JobLogButton video={video} /> : null}
                </div>
                {tab === "captions" && editable && canManage && language !== null ? (
                  <CaptionEditor
                    orgId={orgId}
                    videoId={video.id}
                    tracks={tracks}
                    language={language}
                    onLanguageChange={setCaptionLanguage}
                    currentTime={time}
                    onSeek={seek}
                  />
                ) : null}
                {tab === "overview" ? (
                  editable ? (
                    <>
                      <VideoDetailsForm key={video.id} video={video} folder={folder} />
                      <VideoPublishingForm key={`publishing-${video.id}`} video={video} />
                    </>
                  ) : (
                    <ReadOnlyDetails video={video} folder={folder} />
                  )
                ) : null}
              </div>
              {tab === "overview" ? (
                <div className={COLUMN}>
                  {isInFlight(video.status) && !video.deletedAt ? null : (
                    <InsightsCard
                      video={video}
                      ready={ready}
                      insights={insights}
                      canEdit={editable}
                      currentTime={seconds}
                      onSeek={seek}
                    />
                  )}
                  <VideoInfoCard video={video} canManage={canManage} />
                  {isInFlight(video.status) && !video.deletedAt ? <ReadySoonCard video={video} /> : null}
                  {ready && insights.data ? (
                    <AiStatusCard
                      videoId={video.id}
                      videoStatus={video.status}
                      insights={insights.data}
                      canManage={canManage}
                    />
                  ) : null}
                </div>
              ) : (
                <div className={COLUMN}>
                  <CaptionsCard
                    orgId={orgId}
                    videoId={video.id}
                    canManage={canManage && !video.deletedAt}
                    translating={translating}
                    onEdit={setCaptionLanguage}
                  />
                  <AudioTracksCard
                    videoId={video.id}
                    canManage={canManage && !video.deletedAt}
                    canAddTracks={ready && video.hasVideo && !video.encrypted}
                  />
                </div>
              )}
            </div>
          ) : null}
          {tab === "sharing" ? <SharingTab video={video} canManage={canManage} startAt={seconds} /> : null}
          {tab === "analytics" ? (
            <VideoAnalytics
              videoId={video.id}
              title={video.title}
              duration={video.duration}
              chapters={insights.data?.chapters ?? []}
              canAnnotate={editable}
            />
          ) : null}
          {tab === "settings" ? (
            <div className={COLUMNS}>
              <div className={COLUMN}>
                {canManage && !video.deletedAt ? <MediaCard video={video} /> : null}
                {ready && canManage && !video.sourceDeletedAt ? <ClipCard video={video} /> : null}
                {canManage && !video.deletedAt && (video.status === "ready" || video.status === "failed") ? (
                  <ReplaceFileCard video={video} />
                ) : null}
              </div>
              <div className={COLUMN}>
                {editable ? <PosterCard video={video} /> : null}
                {video.deletedAt ? null : (
                  <ReviewCard
                    orgId={orgId}
                    videoId={video.id}
                    status={video.reviewStatus}
                    canDecide={canManage}
                    canRequest
                  />
                )}
                {canManage && !video.deletedAt ? <DangerZone video={video} /> : null}
              </div>
            </div>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
