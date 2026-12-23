import { Button } from "@vidcastx/ui/components/button";

import type { VideoDetail } from "#app/features/videos/types";
import { LocalDate } from "#app/components/local-date";
import { Notice } from "#app/components/notice";
import { useRestoreVideo, useTakedown } from "#app/features/videos/api/video-mutations";

// On a phone the box in place of the player says the same, so these show from 768px.
const FROM_TABLET = "max-md:hidden";

/** The video sits in the trash: until when, and the way back. */
export function TrashNotice({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const restore = useRestoreVideo();
  return (
    <Notice
      className={FROM_TABLET}
      title="This video is in the trash"
      action={
        canManage ? (
          <Button
            variant="outline"
            size="xs"
            disabled={restore.isPending}
            onClick={() => {
              restore.mutate(video.id);
            }}
          >
            Restore
          </Button>
        ) : null
      }
    >
      It does not play, and it is not in the library. It is deleted for good on <LocalDate value={video.deletesAt} />.
    </Notice>
  );
}

/** The video is taken down: it plays nowhere (MKT-36). */
export function TakedownNotice({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const takedown = useTakedown(video.id);
  return (
    <Notice
      className={FROM_TABLET}
      kind="error"
      title="This video is taken down"
      action={
        canManage ? (
          <Button
            variant="outline"
            size="xs"
            disabled={takedown.isPending}
            onClick={() => {
              takedown.mutate({ action: "reinstate" });
            }}
          >
            Reinstate
          </Button>
        ) : null
      }
    >
      It does not play on the watch page, in embeds or in playlists.
      {video.takedownReason ? ` Reason: ${video.takedownReason}` : null}
    </Notice>
  );
}
