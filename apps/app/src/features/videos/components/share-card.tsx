import type { ReactNode } from "react";
import { useState } from "react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Label } from "@vidcastx/ui/components/label";
import { Switch } from "@vidcastx/ui/components/switch";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { MintedLink, VideoDetail } from "#app/features/videos/types";
import { CopyField } from "#app/components/copy-field";
import { EmbedCode } from "#app/components/embed-code";
import { TimeInput } from "#app/components/time-input";
import { env } from "#app/env";
import { formatDateTime } from "#app/lib/format";
import { buildShareLinks, withOptions, withToken } from "#app/lib/share-links";

type LinkKind = "watch" | "embed" | "signed";

const KINDS = [
  { value: "watch", label: "Watch page" },
  { value: "embed", label: "Embed" },
  { value: "signed", label: "Signed link" },
] as const satisfies readonly { value: LinkKind; label: string }[];

function OptionSwitch({
  label,
  checked,
  onChange,
  children,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-7 items-center gap-2">
      <Label className="flex items-center gap-2 font-medium">
        <Switch checked={checked} onCheckedChange={onChange} />
        {label}
      </Label>
      {children}
    </div>
  );
}

function EmbedPanel({ video, startAt }: { video: VideoDetail; startAt: number }) {
  const [autoplay, setAutoplay] = useState(false);
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(false);
  // Off until asked for; then from where the player was.
  const [start, setStart] = useState<number | null>(null);
  const options = { autoplay, muted, loop, ...(start === null ? {} : { startAt: Math.floor(start) }) };
  const { embedUrl } = buildShareLinks(env.VITE_APP_URL, video.playbackId);
  return (
    <>
      <CopyField id="embed-link" label="Embed link" value={withOptions(embedUrl, options)} />
      <EmbedCode playbackId={video.playbackId} video={video} options={options} />
      <div className="flex flex-col gap-1">
        <OptionSwitch
          label="Autoplay"
          checked={autoplay}
          onChange={(checked) => {
            setAutoplay(checked);
            // Browsers only start a video by themselves without sound.
            if (checked) setMuted(true);
          }}
        />
        <OptionSwitch label="Muted" checked={muted} onChange={setMuted} />
        <OptionSwitch label="Loop" checked={loop} onChange={setLoop} />
        <OptionSwitch
          label="Start at"
          checked={start !== null}
          onChange={(checked) => {
            setStart(checked ? startAt : null);
          }}
        >
          {start === null ? null : (
            <TimeInput label="Start time" className="h-7 w-28 text-xs" value={start} onChange={setStart} />
          )}
        </OptionSwitch>
      </div>
    </>
  );
}

function SignedPanel({ minted, onCreate }: { minted: MintedLink | null; onCreate?: (() => void) | undefined }) {
  if (!minted) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted-foreground text-sm">
          A signed link plays a private video until it expires or you revoke it. Create one below; it is shown once.
        </p>
        <Button variant="outline" disabled={!onCreate} onClick={onCreate}>
          Create a signed link
        </Button>
      </div>
    );
  }
  const urls = buildShareLinks(env.VITE_APP_URL, minted.playbackId);
  return (
    <>
      <CopyField id="signed-watch-link" label="Signed watch link" value={withToken(urls.watchUrl, minted.token)} />
      <CopyField id="signed-embed-link" label="Signed embed URL" value={withToken(urls.embedUrl, minted.token)} />
      <p className="text-muted-foreground text-sm">
        Works until {formatDateTime(minted.expiresAt)}. Copy it now: the link is shown only once.
      </p>
    </>
  );
}

interface ShareCardProps {
  video: VideoDetail;
  /** The signed link just created, whose address is known only now. */
  minted: MintedLink | null;
  /** Where the player was, in seconds: a natural start for an embed. */
  startAt: number;
  /** Takes the person to the form that makes a signed link; absent while the video cannot have one. */
  onCreateSigned?: (() => void) | undefined;
}

/** The watch page, the embed with its code, and signed links, each ready to copy. */
export function ShareCard({ video, minted, startAt, onCreateSigned }: ShareCardProps) {
  const [picked, setPicked] = useState<LinkKind>("watch");
  const [seen, setSeen] = useState(minted);
  // A link that was just made is what the person came for.
  if (minted !== seen) {
    setSeen(minted);
    setPicked("signed");
  }
  const isPublic = video.visibility === "public";
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, video.playbackId);
  const kinds = isPublic ? KINDS.filter((kind) => kind.value !== "signed") : KINDS;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Share links</CardTitle>
        <CardDescription>
          {isPublic
            ? "Anyone with the link can watch. Hand out the watch page or embed it on your own site."
            : "This video is private: these links play only for the people Viewer access lets in."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <SegmentedControl
          aria-label="Kind of link"
          className="self-start"
          value={isPublic && picked === "signed" ? "watch" : picked}
          onValueChange={setPicked}
          options={kinds}
        />
        {picked === "embed" ? <EmbedPanel video={video} startAt={startAt} /> : null}
        {picked === "signed" && !isPublic ? <SignedPanel minted={minted} onCreate={onCreateSigned} /> : null}
        {picked === "watch" || (picked === "signed" && isPublic) ? (
          <CopyField id="watch-link" label="Watch page link" value={watchUrl} />
        ) : null}
      </CardContent>
    </Card>
  );
}
