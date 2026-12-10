import { useState } from "react";
import { Link2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { VideoDetail } from "#app/features/videos/types";
import { CopyField } from "#app/components/copy-field";
import { EmbedSnippets } from "#app/components/embed-snippets";
import { Spinner } from "#app/components/spinner";
import { env } from "#app/env";
import { useCreateShareToken } from "#app/features/videos/api/video-mutations";
import { formatDateTime } from "#app/lib/format";
import { buildShareLinks, withToken } from "#app/lib/share-links";

/** How long a signed link plays. The API caps a token at PLAYBACK_TOKEN_MAX_TTL_SECONDS (seven days by default) and refuses longer with a message the toast shows. */
const LINK_LIFETIMES = [
  { seconds: 3600, label: "1 hour" },
  { seconds: 86_400, label: "1 day" },
  { seconds: 7 * 86_400, label: "7 days" },
] as const;

/** Mints a token and shows the watch and embed links that carry it. */
function SignedLink({ videoId, watchUrl, embedUrl }: { videoId: string; watchUrl: string; embedUrl: string }) {
  const create = useCreateShareToken(videoId);
  const [lifetime, setLifetime] = useState<number>(LINK_LIFETIMES[1].seconds);

  return (
    <div className="flex flex-col gap-3 border-t pt-4">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium">Signed link</span>
        <p className="text-muted-foreground text-xs">
          Share this private video with someone outside the organization. The link stops working when it expires.
        </p>
      </div>
      <div className="flex items-end gap-2">
        <Field className="w-32">
          <FieldLabel htmlFor="link-lifetime">Expires after</FieldLabel>
          <NativeSelect
            id="link-lifetime"
            className="w-full"
            value={String(lifetime)}
            onChange={(event) => {
              setLifetime(Number(event.target.value));
            }}
          >
            {LINK_LIFETIMES.map((option) => (
              <NativeSelectOption key={option.seconds} value={String(option.seconds)}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Button
          variant="outline"
          disabled={create.isPending}
          onClick={() => {
            create.mutate(lifetime);
          }}
        >
          {create.isPending ? <Spinner /> : <Link2 />}
          {create.data ? "Create another" : "Create signed link"}
        </Button>
      </div>
      {create.data ? (
        <div className="flex flex-col gap-3">
          <CopyField id="signed-watch-link" label="Signed watch link" value={withToken(watchUrl, create.data.token)} />
          <CopyField id="signed-embed-link" label="Signed embed URL" value={withToken(embedUrl, create.data.token)} />
          <p className="text-muted-foreground text-xs">Works until {formatDateTime(create.data.expiresAt)}.</p>
        </div>
      ) : null}
    </div>
  );
}

export function ShareCard({ video }: { video: VideoDetail }) {
  const { watchUrl, embedUrl } = buildShareLinks(env.VITE_APP_URL, video.playbackId);
  const isPublic = video.visibility === "public";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Share</CardTitle>
        <CardDescription>
          {isPublic
            ? "Anyone with the link can watch."
            : "This video is private. Create a signed link that expires, or make it public to embed it anywhere."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CopyField id="playback-id" label="Playback ID" value={video.playbackId} />
        {isPublic ? (
          <>
            <CopyField id="watch-link" label="Public link" value={watchUrl} />
            <EmbedSnippets playbackId={video.playbackId} title={video.title} aspectRatio={video.aspectRatio} />
          </>
        ) : null}
        {!isPublic && !video.deletedAt && video.status === "ready" ? (
          <SignedLink videoId={video.id} watchUrl={watchUrl} embedUrl={embedUrl} />
        ) : null}
      </CardContent>
    </Card>
  );
}
