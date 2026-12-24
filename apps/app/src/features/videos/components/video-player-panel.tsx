import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode, Ref } from "react";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Film01, Loading01, RefreshCw01, SlashCircle01, Trash01, Upload01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Progress } from "@vidcastx/ui/components/progress";
import { cn } from "@vidcastx/ui/lib/utils";

import type { Step } from "#app/components/steps";
import type { VideoDetail } from "#app/features/videos/types";
import { AppPlayer } from "#app/components/app-player";
import { LocalDate } from "#app/components/local-date";
import { Steps } from "#app/components/steps";
import { useActiveOrg } from "#app/features/organizations";
import { ACCEPT_ATTRIBUTE, resumeFromFile, useInterruptedUploads } from "#app/features/uploads";
import { useRestoreVideo, useRetryVideo, useTakedown } from "#app/features/videos/api/video-mutations";
import { playbackTokenQueryOptions } from "#app/features/videos/api/video-queries";
import { JobLogButton, NotifyWhenReady, RenditionProgress } from "#app/features/videos/components/processing-details";
import { failureOf } from "#app/features/videos/utils/failure";
import { isInFlight } from "#app/features/videos/utils/video-status";

interface PlaceProps {
  icon?: Icon;
  /** The icon of something that went wrong. */
  failed?: boolean;
  title: string;
  text?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/** The box that stands where the player would, and says why it does not. */
function Place({ icon: PlaceIcon, failed = false, title, text, children, className }: PlaceProps) {
  return (
    <div
      className={cn(
        "bg-secondary border-border flex aspect-video flex-col items-center justify-center gap-4 rounded-xl border p-6 text-center",
        "max-md:aspect-auto max-md:rounded-none max-md:border-x-0 max-md:border-t-0 max-md:px-6 max-md:py-8",
        className,
      )}
    >
      {PlaceIcon ? (
        <PlaceIcon
          aria-hidden
          className={cn(
            "size-6",
            failed ? "text-destructive" : "text-icon",
            PlaceIcon === Loading01 && "motion-safe:animate-spin",
          )}
        />
      ) : null}
      <div className="flex max-w-md flex-col gap-1">
        <h2 className="text-foreground text-base font-semibold">{title}</h2>
        {text ? <p className="text-muted-foreground text-sm">{text}</p> : null}
      </div>
      {children}
    </div>
  );
}

const WIDE_ON_PHONE = "max-md:mt-2 max-md:h-11 max-md:w-full max-md:text-base";

/** On a phone the notice about the trash or a takedown stands here instead of above the player. */
function OffPlace({
  icon,
  title,
  text,
  phone,
}: {
  icon: Icon;
  title: string;
  text: string;
  phone: { title: string; text: ReactNode; action: ReactNode };
}) {
  return (
    <>
      <Place icon={icon} title={title} text={text} className="max-md:hidden" />
      <Place icon={icon} title={phone.title} text={phone.text} className="md:hidden">
        {phone.action}
      </Place>
    </>
  );
}

function TrashedPlace({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const restore = useRestoreVideo();
  return (
    <OffPlace
      icon={Trash01}
      title="Not playing while it is in the trash"
      text="Links and embeds show “Video not found” until you restore it."
      phone={{
        title: "This video is in the trash",
        text: (
          <>
            It does not play, and it is not in the library.
            {video.deletesAt ? (
              <>
                {" "}
                It is deleted for good on <LocalDate value={video.deletesAt} />.
              </>
            ) : null}
          </>
        ),
        action: canManage ? (
          <Button
            className={WIDE_ON_PHONE}
            disabled={restore.isPending}
            onClick={() => {
              restore.mutate(video.id);
            }}
          >
            Restore
          </Button>
        ) : null,
      }}
    />
  );
}

function TakenDownPlace({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const takedown = useTakedown(video.id);
  return (
    <OffPlace
      icon={SlashCircle01}
      title="Not playing while it is taken down"
      text="Viewers read “Video not found”. Your team can still change everything here."
      phone={{
        title: "This video is taken down",
        text: `It does not play on the watch page, in embeds or in playlists.${
          video.takedownReason ? ` Reason: ${video.takedownReason}` : ""
        }`,
        action: canManage ? (
          <Button
            variant="outline"
            className={WIDE_ON_PHONE}
            disabled={takedown.isPending}
            onClick={() => {
              takedown.mutate({ action: "reinstate" });
            }}
          >
            Reinstate
          </Button>
        ) : null,
      }}
    />
  );
}

function FailedPlace({ video, canManage, onReplace }: VideoPlayerPanelProps) {
  const retry = useRetryVideo(video.id);
  const failure = failureOf(video);
  if (!canManage) {
    const next = failure.action === "replace" ? "replace the file" : "try again";
    return (
      <Place
        icon={AlertCircle}
        failed
        title={failure.title}
        text={`Processing stopped. An owner or admin can ${next}.`}
      />
    );
  }
  return (
    <Place icon={AlertCircle} failed title={failure.title} text={failure.text}>
      {failure.action === "replace" ? (
        <Button className="mt-2 max-md:h-11 max-md:w-full max-md:text-base" onClick={onReplace}>
          <Upload01 />
          Replace file
        </Button>
      ) : (
        <Button
          className="mt-2 max-md:h-11 max-md:w-full max-md:text-base"
          disabled={retry.isPending}
          onClick={() => {
            retry.mutate();
          }}
        >
          <RefreshCw01 />
          Try again
        </Button>
      )}
    </Place>
  );
}

/** An upload that stopped goes on with the same file, in the browser that started it. */
function DraftPlace({ video }: { video: VideoDetail }) {
  const upload = useInterruptedUploads().find((item) => item.videoId === video.id);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  // Another browser's upload, one of this tab's, or an import the server is still fetching.
  if (!upload || !video.canEdit) {
    return (
      <Place
        icon={Upload01}
        title="Waiting for the file"
        text="This page updates by itself once the file has reached the server."
      />
    );
  }

  async function onFile(file: File) {
    if (!upload) return;
    setBusy(true);
    await resumeFromFile(upload, file);
    setBusy(false);
  }

  return (
    <Place
      icon={Upload01}
      title="The upload was not finished"
      text="Choose the same file again, and it goes on where it stopped."
    >
      <input
        ref={input}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        aria-label={`Choose ${upload.filename}`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void onFile(file);
        }}
      />
      <Button
        className="mt-2 max-md:h-11 max-md:w-full max-md:text-base"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <Upload01 />
        Choose the file
      </Button>
    </Place>
  );
}

function processingSteps(status: VideoDetail["status"]): Step[] {
  const transcoding = status === "dispatched" || status === "processing";
  return [
    { title: "Upload", text: "The file has reached the server.", state: "done" },
    { title: "Queue", text: "One video at a time for each organization.", state: transcoding ? "done" : "current" },
    {
      title: "Transcode",
      text: "Makes the stream, the poster and the preview.",
      state: transcoding ? "current" : "waiting",
    },
    { title: "Ready", text: "Plays everywhere. Captions and AI come next.", state: "waiting" },
  ];
}

function placeTitle({ status, progress }: VideoDetail): string {
  if (status === "processing") return progress === null ? "Processing" : `Processing ${String(progress)}%`;
  return status === "dispatched" ? "Starting" : "Waiting for its turn";
}

function WorkingPlace({ video }: { video: VideoDetail }) {
  const waiting = video.status === "queued" || video.status === "uploaded";
  return (
    <Place
      title={placeTitle(video)}
      text={
        waiting ? "Another video of this organization goes first." : "This page updates by itself. You can leave it."
      }
    >
      {video.status === "processing" ? (
        <Progress value={video.progress} aria-label="Processing" className="w-full max-w-82" />
      ) : null}
      <div className="w-full max-w-84 pt-2 pb-5 text-left">
        <Steps label="Steps to ready" steps={processingSteps(video.status)} />
      </div>
    </Place>
  );
}

/** Why there is nothing to play yet. */
function NotPlayable(props: VideoPlayerPanelProps) {
  const { video } = props;
  if (video.status === "failed") return <FailedPlace {...props} />;
  if (video.status === "draft") return <DraftPlace video={video} />;
  return <WorkingPlace video={video} />;
}

function Player({ video, handle, onTimeUpdate, startAt }: VideoPlayerPanelProps) {
  const { id: orgId } = useActiveOrg();
  const signed = video.playbackPolicy === "signed";
  const token = useQuery(playbackTokenQueryOptions(orgId, video.id, signed));

  if (signed && token.isPending) {
    return (
      <Place icon={Loading01} title="Getting permission to play" text="This film is private. It takes a moment." />
    );
  }
  if (signed && token.isLoadingError) {
    return (
      // On the dark ground of the player it stands in for.
      <Place
        icon={Film01}
        title="Could not authorize playback"
        text="The server gave no playback token. The film itself is safe."
        className="dark bg-media-bg border-transparent"
      >
        <Button
          variant="outline"
          className="mt-2 max-md:h-11 max-md:w-full max-md:text-base"
          onClick={() => {
            void token.refetch();
          }}
        >
          <RefreshCw01 />
          Try again
        </Button>
      </Place>
    );
  }
  return (
    <div className="overflow-hidden rounded-xl max-md:rounded-none">
      <AppPlayer
        playbackId={video.playbackId}
        token={token.data?.token}
        handle={handle}
        onTimeUpdate={onTimeUpdate}
        startAt={startAt}
        countViews={false}
        options={{ noTitle: true }}
      />
    </div>
  );
}

interface VideoPlayerPanelProps {
  video: VideoDetail;
  handle: Ref<VidcastxPlayerHandle>;
  onTimeUpdate: (seconds: number) => void;
  /** Park the playhead here (seconds) when the player loads. */
  startAt?: number;
  /** Replacing, retrying, restoring and reinstating need an owner or admin. */
  canManage: boolean;
  onReplace: () => void;
  className?: string;
}

/** The player, or the reason there is nothing to play. A long video plays while its last renditions are made. */
export function VideoPlayerPanel(props: VideoPlayerPanelProps) {
  const { video, canManage, className } = props;
  const off = Boolean(video.deletedAt) || Boolean(video.takenDownAt);
  const playable = !off && video.playbackUrl !== null;
  const jobLog = !off && (isInFlight(video.status) || video.status === "failed");

  return (
    // On a phone the player stays under the top bar while the page scrolls.
    <div
      className={cn("flex min-w-0 flex-col gap-3", playable && "max-md:sticky max-md:top-14 max-md:z-10", className)}
    >
      {video.deletedAt ? <TrashedPlace video={video} canManage={canManage} /> : null}
      {video.takenDownAt && !video.deletedAt ? <TakenDownPlace video={video} canManage={canManage} /> : null}
      {playable ? <Player {...props} /> : null}
      {off || playable ? null : <NotPlayable {...props} />}
      {!off && video.transcode ? <RenditionProgress transcode={video.transcode} className="max-md:px-4" /> : null}
      {jobLog ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 max-md:px-4">
          {isInFlight(video.status) ? <NotifyWhenReady video={video} /> : null}
          <JobLogButton video={video} />
        </div>
      ) : null}
    </div>
  );
}
