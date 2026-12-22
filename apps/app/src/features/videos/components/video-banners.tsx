import { CalendarDate, Flag01, RefreshCcw01, Trash01 } from "@untitledui/icons";
import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoDetail } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { LocalDate } from "#app/components/local-date";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";
import {
  useDeleteVideoPermanently,
  useRestoreVideo,
  useTakedown,
  useUpdateVideo,
} from "#app/features/videos/api/video-mutations";
import { formatDateTime } from "#app/lib/format";
import { daysUntilPurge, purgeDate, trashRetentionDays } from "#app/lib/trash";
import { useHydrated } from "#app/lib/use-hydrated";

interface BannerProps {
  tone: "neutral" | "danger" | "brand";
  icon: Icon;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}

const TONES = {
  neutral: { box: "bg-secondary border-input", icon: "bg-background text-muted-foreground", title: "text-foreground" },
  danger: {
    box: "border-utility-red-200 bg-utility-red-50",
    icon: "bg-utility-red-200/60 text-destructive",
    title: "text-destructive",
  },
  brand: {
    box: "border-primary bg-brand-subtle",
    icon: "bg-utility-brand-200/60 text-brand-secondary",
    title: "text-foreground",
  },
} as const;

/** A strip above the page about the state the whole video is in, with what can be done about it. */
function Banner({ tone, icon: Icon, title, children, actions }: BannerProps) {
  const colors = TONES[tone];
  return (
    <section
      aria-label={title}
      className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border p-3.5 shadow-xs", colors.box)}
    >
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", colors.icon)}>
        <Icon aria-hidden className="size-4.5" />
      </span>
      <div className="min-w-60 flex-1 text-sm">
        <p className={cn("font-semibold", colors.title)}>{title}</p>
        <p className="text-muted-foreground">{children}</p>
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </section>
  );
}

/** Shown while the video sits in the trash: until when it can come back, and both ways out. */
export function TrashedBanner({
  video,
  deletedAt,
  canManage,
}: {
  video: VideoDetail;
  deletedAt: Date;
  canManage: boolean;
}) {
  const { id: orgId } = useActiveOrg();
  const settings = useQuery(organizationSettingsQueryOptions(orgId));
  const restore = useRestoreVideo();
  const remove = useDeleteVideoPermanently();
  const [confirming, setConfirming] = useState(false);
  const [now] = useState(() => Date.now());
  const retention = trashRetentionDays(settings.data);
  const days = daysUntilPurge(deletedAt, now, retention);

  return (
    <>
      <Banner
        tone="neutral"
        icon={Trash01}
        title="This video is in the trash"
        actions={
          canManage ? (
            <>
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => {
                  setConfirming(true);
                }}
              >
                Delete forever
              </Button>
              <Button
                disabled={restore.isPending}
                onClick={() => {
                  restore.mutate(video.id);
                }}
              >
                <RefreshCcw01 />
                Restore
              </Button>
            </>
          ) : null
        }
      >
        Its links and embeds don&apos;t play. It is deleted for good on{" "}
        <LocalDate value={purgeDate(deletedAt, retention)} /> ({days} {days === 1 ? "day" : "days"} left).
      </Banner>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete permanently?"
        description={`"${video.title}", its renditions, captions and stats are removed. This cannot be undone.`}
        confirmLabel="Delete permanently"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(video.id, {
            onSuccess: () => {
              setConfirming(false);
            },
          });
        }}
      />
    </>
  );
}

/** Shown while the video is taken down: it plays nowhere (MKT-36). */
export function TakenDownBanner({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const takedown = useTakedown(video.id);
  return (
    <Banner
      tone="danger"
      icon={Flag01}
      title="This video is taken down"
      actions={
        canManage ? (
          <>
            <Link to="/settings/audit-log" className={buttonVariants({ variant: "ghost" })}>
              View audit entry
            </Link>
            <Button
              variant="outline"
              disabled={takedown.isPending}
              onClick={() => {
                takedown.mutate({ action: "reinstate" });
              }}
            >
              Restore playback
            </Button>
          </>
        ) : null
      }
    >
      It does not play on the watch page, in embeds or in playlists. Taken down
      {video.takenDownBy ? ` by ${video.takenDownBy}` : ""} on <LocalDate value={video.takenDownAt} />
      {video.takedownReason ? `: “${video.takedownReason}”` : "."}
    </Banner>
  );
}

/** Shown on a private video with a publishing time. */
export function ScheduledBanner({
  video,
  scheduledAt,
  canEdit,
}: {
  video: VideoDetail;
  scheduledAt: Date;
  canEdit: boolean;
}) {
  const update = useUpdateVideo(video.id);
  const hydrated = useHydrated();
  return (
    <Banner
      tone="brand"
      icon={CalendarDate}
      title={`Publishes ${formatDateTime(scheduledAt, hydrated ? undefined : "UTC")}`}
      actions={
        canEdit ? (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                document.querySelector<HTMLInputElement>("#scheduledAt")?.focus();
              }}
            >
              Change
            </Button>
            <Button
              variant="outline"
              disabled={update.isPending}
              onClick={() => {
                update.mutate({ visibility: "public" });
              }}
            >
              Publish now
            </Button>
          </>
        ) : null
      }
    >
      Private until then. Signed links keep working.
    </Banner>
  );
}
