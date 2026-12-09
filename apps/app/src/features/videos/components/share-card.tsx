import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import type { VideoDetail } from "#app/features/videos/types";
import { CopyField } from "#app/components/copy-field";
import { EmbedSnippets } from "#app/components/embed-snippets";
import { env } from "#app/env";
import { buildShareLinks } from "#app/lib/share-links";

export function ShareCard({ video }: { video: VideoDetail }) {
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, video.playbackId);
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
            <CopyField id="watch-link" label="Public link" value={watchUrl} />
            <EmbedSnippets playbackId={video.playbackId} />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
