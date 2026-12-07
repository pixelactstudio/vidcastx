import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Label } from "@vidcastx/ui/components/label";
import { Textarea } from "@vidcastx/ui/components/textarea";

import type { VideoDetail } from "#app/features/videos/types";
import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { env } from "#app/env";
import { buildShareLinks } from "#app/lib/share-links";

export function ShareCard({ video }: { video: VideoDetail }) {
  const links = buildShareLinks(env.VITE_APP_URL, video.playbackId);
  const isPublic = video.visibility === "public";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Share</CardTitle>
        <CardDescription>
          {isPublic
            ? "Anyone with the link can watch."
            : "This video is private. Make it public to share a link or embed it."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CopyField id="playback-id" label="Playback ID" value={video.playbackId} />
        {isPublic ? (
          <>
            <CopyField id="watch-link" label="Public link" value={links.watchUrl} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="embed-code">Embed code</Label>
              <Textarea id="embed-code" readOnly rows={3} className="font-mono" value={links.iframe} />
              <div>
                <CopyButton value={links.iframe} label="Copy embed code" />
              </div>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
