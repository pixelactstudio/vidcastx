import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoDialog } from "#app/features/videos/components/video-header";
import type { VideoDetail, VideoInsights } from "#app/features/videos/types";
import type { VideoTab } from "#app/features/videos/utils/video-tabs";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { VideoAnalytics } from "#app/features/analytics";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { useDeleteVideoPermanently } from "#app/features/videos/api/video-mutations";
import {
  captionsQueryOptions,
  insightsQueryOptions,
  videoQueryOptions,
  viewerSettingsQueryOptions,
} from "#app/features/videos/api/video-queries";
import { AccessTab } from "#app/features/videos/components/access-tab";
import { AiProcessing } from "#app/features/videos/components/ai-processing";
import { CaptionEditor } from "#app/features/videos/components/caption-editor";
import { CaptionsList } from "#app/features/videos/components/captions-list";
import { ClipDialog } from "#app/features/videos/components/clip-dialog";
import { DetailsTab } from "#app/features/videos/components/details-tab";
import { FilesTab } from "#app/features/videos/components/files-tab";
import { ReplaceFileDialog } from "#app/features/videos/components/replace-file-dialog";
import { ReviewTab } from "#app/features/videos/components/review-tab";
import { ShareDialog } from "#app/features/videos/components/share-dialog";
import { SidePanel } from "#app/features/videos/components/side-panel";
import { TakedownDialog } from "#app/features/videos/components/takedown-dialog";
import { TrashVideoDialog } from "#app/features/videos/components/trash-video-dialog";
import { VideoHeader } from "#app/features/videos/components/video-header";
import { TakedownNotice, TrashNotice } from "#app/features/videos/components/video-notices";
import { VideoPageFailed, VideoPageLoading } from "#app/features/videos/components/video-page-states";
import { VideoPlayerPanel } from "#app/features/videos/components/video-player-panel";
import { VIDEO_TAB_LABELS, VIDEO_TABS } from "#app/features/videos/utils/video-tabs";
import { isRefusal } from "#app/lib/api-error";
import { folderQueryOptions } from "#app/lib/folder-query";

/** From this width the panel stands beside the player; below it, "Transcript" is a tab. */
const WIDE = "(min-width: 80rem)";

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

/** The languages a queued or running translation will add. */
function translatingLanguages(insights: VideoInsights | undefined): string[] {
  return (
    insights?.stages.flatMap(({ stage, status, language }) =>
      stage === "translate" && (status === "pending" || status === "processing") && language ? [language] : [],
    ) ?? []
  );
}

/** The folder a video is in, by name; the library's root has none. */
function useFolderName(video: VideoDetail | undefined): string | null {
  const { id: orgId } = useActiveOrg();
  const folderId = video?.folderId ?? null;
  const folder = useQuery(folderQueryOptions(orgId, folderId ?? "", folderId !== null));
  return folderId === null ? null : (folder.data?.name ?? null);
}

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
  /** The signed-in person, who writes the review comments. */
  userName: string;
}

export function VideoPage({ videoId, ...props }: VideoPageProps) {
  const { id: orgId } = useActiveOrg();
  const video = useQuery(videoQueryOptions(orgId, videoId));
  const folderName = useFolderName(video.data);
  useRefreshInsightsWhenReady(orgId, video.data);

  if (video.isPending) return <VideoPageLoading />;
  // A refresh that failed leaves the video on screen; that it is gone does not.
  if (video.isLoadingError || isRefusal(video.error)) {
    return (
      <VideoPageFailed
        error={video.error}
        onRetry={() => {
          void video.refetch();
        }}
      />
    );
  }
  return <LoadedVideoPage key={video.data.id} video={video.data} folderName={folderName} {...props} />;
}

interface LoadedVideoPageProps extends Omit<VideoPageProps, "videoId"> {
  video: VideoDetail;
  /** Null for a video in the library's root, and until the folder has loaded. */
  folderName: string | null;
}

/** The dialogs the head of the page opens. */
function VideoDialogs({
  video,
  dialog,
  access,
  accessError,
  onRetryAccess,
  currentTime,
  onClose,
}: {
  video: VideoDetail;
  dialog: VideoDialog | null;
  onClose: () => void;
} & Pick<Parameters<typeof ShareDialog>[0], "access" | "accessError" | "onRetryAccess" | "currentTime">) {
  const router = useRouter();
  const remove = useDeleteVideoPermanently();
  const close = (open: boolean) => {
    if (!open) onClose();
  };

  return (
    <>
      <ShareDialog
        video={video}
        access={access}
        accessError={accessError}
        onRetryAccess={onRetryAccess}
        currentTime={currentTime}
        open={dialog === "share"}
        onOpenChange={close}
      />
      <ClipDialog video={video} open={dialog === "clip"} onOpenChange={close} />
      <ReplaceFileDialog video={video} open={dialog === "replace"} onOpenChange={close} />
      <TrashVideoDialog video={video} open={dialog === "trash"} onOpenChange={close} />
      <TakedownDialog videoId={video.id} open={dialog === "takedown"} onOpenChange={close} />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={close}
        title="Delete permanently?"
        description={`“${video.title}” and all its files are deleted. This cannot be undone.`}
        confirmLabel="Delete permanently"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          // The page goes with the video, so this waits on the promise rather than on a callback of the page.
          void remove.mutateAsync(video.id).then(() => {
            router.history.push("/trash");
          });
        }}
      />
    </>
  );
}

function LoadedVideoPage(props: LoadedVideoPageProps) {
  const { video, folderName, startAt, tab, onTabChange, userName, moveDialog, playlists } = props;
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const playerHandle = useRef<VidcastxPlayerHandle>(null);
  const [time, setTime] = useState(startAt ?? 0);
  const [dialog, setDialog] = useState<VideoDialog | null>(null);
  const [editing, setEditing] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [captionLanguage, setCaptionLanguage] = useState<string | null>(null);
  const captionsOpener = useRef<Element | null>(null);
  const [panelTakesFocus, setPanelTakesFocus] = useState(false);

  const trashed = Boolean(video.deletedAt);
  const manage = canManage && !trashed;
  const ready = video.status === "ready" && !trashed && !video.takenDownAt;
  const insights = useQuery({ ...insightsQueryOptions(orgId, video.id), enabled: ready });
  const translating = translatingLanguages(insights.data);
  const captions = useQuery({ ...captionsQueryOptions(orgId, video.id, translating.length > 0), enabled: !trashed });
  const tracks = captions.data?.captions ?? [];
  const viewer = useQuery({
    ...viewerSettingsQueryOptions(orgId, video.id),
    enabled: video.visibility === "private" && !trashed,
  });
  const access = video.visibility === "public" ? "public" : viewer.data?.access;

  const editorTrack = manage ? tracks.find((track) => track.language === captionLanguage) : undefined;
  const firstTrack = tracks.find((track) => track.default) ?? tracks[0];
  const detailsShown = tab === "details" || tab === "transcript";
  const noCaptions = tab === "captions" && captions.data?.captions.length === 0;
  // Something else waits for an answer, so Share is not the main button.
  const waiting = editing || unsaved || editorTrack !== undefined || noCaptions;

  // A form left behind is gone.
  useEffect(() => {
    if (!detailsShown) setEditing(false);
  }, [detailsShown]);

  // "Transcript" is a tab only while the panel is not beside the player.
  useEffect(() => {
    if (tab !== "transcript" || typeof globalThis.matchMedia !== "function") return;
    const wide = globalThis.matchMedia(WIDE);
    const leave = () => {
      if (wide.matches) onTabChange("details");
    };
    leave();
    wide.addEventListener("change", leave);
    return () => {
      wide.removeEventListener("change", leave);
    };
  }, [tab, onTabChange]);

  const editCaptions = (language: string) => {
    captionsOpener.current = document.activeElement;
    setPanelTakesFocus(false);
    setCaptionLanguage(language);
    if (typeof globalThis.matchMedia === "function" && !globalThis.matchMedia(WIDE).matches) onTabChange("transcript");
  };
  const seek = (to: number) => {
    playerHandle.current?.seekTo(to);
  };
  const replace = () => {
    setDialog("replace");
  };
  const panelClass = cn(tab !== "transcript" && "max-xl:hidden");
  const details = (
    <DetailsTab video={video} editable={video.canEdit && !trashed} editing={editing} onEditingChange={setEditing} />
  );
  const crumbs = [
    { label: "Library", to: "/library" as const },
    ...(video.folderId && folderName ? [{ label: folderName, to: "/library" as const, folder: video.folderId }] : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <VideoHeader
        video={video}
        crumbs={crumbs}
        waiting={waiting}
        copyable={access !== undefined && access !== "token"}
        onDialog={setDialog}
        playlists={playlists(video)}
      />
      {trashed ? <TrashNotice video={video} canManage={canManage} /> : null}
      {video.takenDownAt && !trashed ? <TakedownNotice video={video} canManage={canManage} /> : null}

      {/* Under 1280px the three are parts of the page's one column; from there on the panel is a second one. */}
      <div className="max-xl:contents xl:grid xl:grid-cols-[minmax(0,1fr)_22.5rem] xl:grid-rows-[auto_1fr] xl:gap-x-6 xl:gap-y-5">
        <VideoPlayerPanel
          video={video}
          handle={playerHandle}
          startAt={startAt}
          canManage={canManage}
          onReplace={replace}
          onTimeUpdate={setTime}
          className="max-md:order-first max-md:-mx-4 max-md:-mt-5 xl:col-start-1"
        />
        {trashed ? (
          <div className="min-w-0 xl:col-start-1">{details}</div>
        ) : (
          <Tabs
            value={tab}
            className="min-w-0 gap-5 xl:col-start-1"
            onValueChange={(next) => {
              const chosen = VIDEO_TABS.find((item) => item === next);
              if (chosen) onTabChange(chosen);
            }}
          >
            <TabsList aria-label="Video" className="max-md:-mx-4 max-md:w-auto max-md:px-4 md:gap-5">
              {VIDEO_TABS.map((item) => (
                <TabsTrigger key={item} value={item} className={cn(item === "transcript" && "xl:hidden")}>
                  {VIDEO_TAB_LABELS[item]}
                </TabsTrigger>
              ))}
            </TabsList>
            <TabsContent value={tab} className={cn(tab === "transcript" && "max-xl:hidden")}>
              {detailsShown ? details : null}
              {tab === "captions" ? (
                <div className="flex flex-col gap-8">
                  <CaptionsList
                    videoId={video.id}
                    canManage={manage}
                    translating={translating}
                    canTranslate={insights.data?.status !== "disabled"}
                    onEdit={editCaptions}
                  />
                  {ready && insights.data ? (
                    <AiProcessing videoId={video.id} insights={insights.data} canManage={manage} />
                  ) : null}
                </div>
              ) : null}
              {tab === "access" ? (
                <AccessTab
                  video={video}
                  onDirtyChange={setUnsaved}
                  onChangeSchedule={() => {
                    setEditing(true);
                    onTabChange("details");
                  }}
                />
              ) : null}
              {tab === "files" ? (
                <FilesTab video={video} canManage={canManage} onDirtyChange={setUnsaved} onReplace={replace} />
              ) : null}
              {tab === "analytics" ? (
                <VideoAnalytics
                  videoId={video.id}
                  title={video.title}
                  duration={video.duration}
                  uploadedAt={video.createdAt}
                  chapters={insights.data?.chapters ?? []}
                  canAnnotate={canEdit}
                />
              ) : null}
              {tab === "review" ? (
                <ReviewTab videoId={video.id} status={video.reviewStatus} userName={userName} canDecide={canManage} />
              ) : null}
            </TabsContent>
          </Tabs>
        )}
        {trashed ? null : editorTrack ? (
          <CaptionEditor
            orgId={orgId}
            videoId={video.id}
            tracks={tracks}
            language={editorTrack.language}
            onLanguageChange={setCaptionLanguage}
            currentTime={time}
            onSeek={seek}
            onClose={() => {
              setCaptionLanguage(null);
              // Back to the button that opened it; the panel's own one is new when it returns.
              const opener = captionsOpener.current;
              if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
              else setPanelTakesFocus(true);
            }}
            className={panelClass}
          />
        ) : (
          <SidePanel
            video={video}
            ready={ready}
            insights={insights}
            canEdit={video.canEdit}
            currentTime={time}
            onSeek={seek}
            onEditCaptions={
              manage && firstTrack
                ? () => {
                    editCaptions(firstTrack.language);
                  }
                : undefined
            }
            focusEditCaptions={panelTakesFocus}
            className={panelClass}
          />
        )}
      </div>

      <VideoDialogs
        video={video}
        dialog={dialog}
        access={access}
        accessError={viewer.isFetching ? null : viewer.error}
        onRetryAccess={() => {
          void viewer.refetch();
        }}
        currentTime={Math.floor(time)}
        onClose={() => {
          setDialog(null);
        }}
      />
      {moveDialog(video, dialog === "move", (open) => {
        setDialog(open ? "move" : null);
      })}
    </div>
  );
}
