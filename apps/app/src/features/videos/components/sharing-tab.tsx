import { useRef, useState } from "react";

import type { MintedLink, VideoDetail } from "#app/features/videos/types";
import { useActiveOrg } from "#app/features/organizations";
import { CallsToActionCard } from "#app/features/videos/components/calls-to-action-card";
import { PlaybackIdsCard } from "#app/features/videos/components/playback-ids-card";
import { ShareCard } from "#app/features/videos/components/share-card";
import { SignedLinksCard } from "#app/features/videos/components/signed-links-card";
import { ViewerAccessCard } from "#app/features/videos/components/viewer-access-card";

interface SharingTabProps {
  video: VideoDetail;
  canManage: boolean;
  /** Where the player was, in seconds. */
  startAt: number;
}

/** Links and embeds to the left, who may use them to the right. */
export function SharingTab({ video, canManage, startAt }: SharingTabProps) {
  const { id: orgId } = useActiveOrg();
  const [minted, setMinted] = useState<MintedLink | null>(null);
  const signedLinks = useRef<HTMLDivElement>(null);
  const live = !video.deletedAt;
  const canSign = live && video.visibility !== "public" && video.status === "ready";

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <ShareCard
          video={video}
          minted={minted}
          startAt={startAt}
          onCreateSigned={
            canSign
              ? () => {
                  signedLinks.current?.scrollIntoView({ block: "center" });
                  signedLinks.current?.querySelector("input")?.focus();
                }
              : undefined
          }
        />
        {canSign ? <SignedLinksCard ref={signedLinks} videoId={video.id} onCreated={setMinted} /> : null}
        {live ? <CallsToActionCard orgId={orgId} videoId={video.id} canManage={canManage} /> : null}
      </div>
      {live ? (
        <div className="flex min-w-0 flex-col gap-6">
          <ViewerAccessCard orgId={orgId} video={video} canManage={canManage} />
          <PlaybackIdsCard videoId={video.id} canManage={canManage} />
        </div>
      ) : null}
    </div>
  );
}
