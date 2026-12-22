import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Flag01, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import type { VideoDetail } from "#app/features/videos/types";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";
import { TakedownDialog } from "#app/features/videos/components/takedown-dialog";
import { TrashVideoDialog } from "#app/features/videos/components/trash-video-dialog";
import { trashRetentionDays } from "#app/lib/trash";

/** The two ways to stop a video from playing: for good, or until it is restored. */
export function DangerZone({ video }: { video: VideoDetail }) {
  const { id: orgId } = useActiveOrg();
  const settings = useQuery(organizationSettingsQueryOptions(orgId));
  const [dialog, setDialog] = useState<"trash" | "takedown" | null>(null);

  return (
    <Card className="border-utility-red-200">
      <CardHeader>
        <CardTitle className="text-destructive">Danger zone</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col divide-y text-sm">
        <div className="flex flex-col items-start gap-2 pb-4">
          <div>
            <p className="font-medium">Move to trash</p>
            <p className="text-muted-foreground">
              Restorable for {trashRetentionDays(settings.data)} days. Links stop working now.
            </p>
          </div>
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              setDialog("trash");
            }}
          >
            <Trash01 />
            Move to trash
          </Button>
        </div>
        {video.takenDownAt ? null : (
          <div className="flex flex-col items-start gap-2 pt-4">
            <div>
              <p className="font-medium">Take this video down</p>
              <p className="text-muted-foreground">
                It stops playing on the watch page, in embeds and in playlists. Owners and admins only.
              </p>
            </div>
            <Button
              variant="outline"
              className="text-destructive hover:text-destructive"
              onClick={() => {
                setDialog("takedown");
              }}
            >
              <Flag01 />
              Take down
            </Button>
          </div>
        )}
      </CardContent>
      <TakedownDialog
        videoId={video.id}
        open={dialog === "takedown"}
        onOpenChange={(open) => {
          setDialog(open ? "takedown" : null);
        }}
      />
      <TrashVideoDialog
        video={video}
        open={dialog === "trash"}
        onOpenChange={(open) => {
          setDialog(open ? "trash" : null);
        }}
      />
    </Card>
  );
}
