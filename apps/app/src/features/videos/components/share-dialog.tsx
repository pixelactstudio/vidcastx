import { useId, useState } from "react";
import { Link01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Checkbox } from "@vidcastx/ui/components/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { Label } from "@vidcastx/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { MintedLink, VideoDetail, VideoViewerSettings } from "#app/features/videos/types";
import type { MarkupKind } from "#app/lib/highlight-markup";
import { CodeBlock } from "#app/components/code-block";
import { CopyField } from "#app/components/copy-field";
import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { SecretDialog } from "#app/components/secret-dialog";
import { env } from "#app/env";
import { useCanEdit } from "#app/features/organizations";
import { useCreateShareLink } from "#app/features/videos/api/video-mutations";
import { ShareLinkFormSchema } from "#app/features/videos/validator/share-link-schema";
import { formatDateTime, formatDuration } from "#app/lib/format";
import { highlightMarkup } from "#app/lib/highlight-markup";
import { buildEmbedCode, buildShareLinks, iframeHtml, withOptions, withToken } from "#app/lib/share-links";

export type ViewerAccess = "public" | VideoViewerSettings["access"];

const DESCRIPTIONS = {
  public: "Send the link, or embed the video on your own site.",
  password: "Send the link and the password. Viewers type it on the watch page or in the embed.",
  members: "Only signed-in members of this organization can watch from these.",
  token:
    "It is private. Make a signed link for one person or group. The link stops working when it expires, or when you revoke it.",
} as const satisfies Record<ViewerAccess, string>;

const SNIPPETS = [
  { value: "responsive", label: "Responsive", language: "HTML" },
  { value: "fixed", label: "Fixed size", language: "HTML" },
  { value: "component", label: "Web component", language: "HTML" },
  { value: "react", label: "React", language: "React" },
  { value: "oembed", label: "oEmbed", language: "oEmbed URL" },
] as const;
type Snippet = (typeof SNIPPETS)[number]["value"];

const COLORS = {
  plain: undefined,
  tag: "text-code-accent",
  attribute: "text-code-key",
  string: "text-code-string",
} as const satisfies Record<MarkupKind, string | undefined>;

interface Options {
  autoplay: boolean;
  muted: boolean;
  loop: boolean;
  startAt?: number;
}

function snippetsFor(video: VideoDetail, options: Options): Record<Snippet, string> {
  const [component, react, responsive, oembed] = buildEmbedCode({
    appUrl: env.VITE_APP_URL,
    apiUrl: env.VITE_API_URL,
    playbackId: video.playbackId,
    video,
    options,
  });
  const { embedUrl } = buildShareLinks(env.VITE_APP_URL, video.playbackId);
  const fixed = iframeHtml(
    withOptions(embedUrl, options).replaceAll("&", "&amp;"),
    video.title,
    'width="640" height="360" style="border:0"',
  );
  return { responsive: responsive.code, fixed, component: component.code, react: react.code, oembed: oembed.code };
}

function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <Label className="flex w-fit items-center gap-2 font-medium pointer-coarse:min-h-11">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      {label}
    </Label>
  );
}

/** The link, the code to embed it and the playback ID, for a video that needs no signature. */
function Links({ video, currentTime }: { video: VideoDetail; currentTime: number }) {
  const labelId = useId();
  // Where the player was when the dialog opened; it plays on behind it.
  const [at] = useState(() => Math.floor(currentTime));
  const [fromThere, setFromThere] = useState(false);
  const [snippet, setSnippet] = useState<Snippet>("responsive");
  const [autoplay, setAutoplay] = useState(false);
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(false);
  const startAt = fromThere ? at : undefined;
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, video.playbackId);
  const code = snippetsFor(video, { autoplay, muted, loop, startAt })[snippet];
  const language = SNIPPETS.find((item) => item.value === snippet)?.language;

  return (
    <DialogBody>
      <div className="flex flex-col gap-3">
        <CopyField id="share-link" label="Link" value={withOptions(watchUrl, { startAt })} />
        {at > 0 ? <Tick label={`Start at ${formatDuration(at)}`} checked={fromThere} onChange={setFromThere} /> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <p id={labelId} className="text-foreground text-sm font-medium">
          Embed code
        </p>
        <div className="max-w-full overflow-x-auto">
          <SegmentedControl
            aria-label="Kind of embed code"
            value={snippet}
            onValueChange={setSnippet}
            options={SNIPPETS}
          />
        </div>
        <CodeBlock header={language} code={code}>
          <pre className="break-all whitespace-pre-wrap">
            <code>
              {highlightMarkup(code).map((token, index) => (
                <span key={index} className={COLORS[token.kind]}>
                  {token.text}
                </span>
              ))}
            </code>
          </pre>
        </CodeBlock>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Tick
            label="Autoplay"
            checked={autoplay}
            onChange={(next) => {
              setAutoplay(next);
              // Browsers only start a video by themselves without sound.
              if (next) setMuted(true);
            }}
          />
          <Tick label="Muted" checked={muted} onChange={setMuted} />
          <Tick label="Loop" checked={loop} onChange={setLoop} />
        </div>
      </div>
      <CopyField
        id="share-playback-id"
        label="Playback ID"
        value={video.playbackId}
        description="For your own player and for the API."
      />
    </DialogBody>
  );
}

/** How long a signed link plays. The API caps a token at PLAYBACK_TOKEN_MAX_TTL_SECONDS (seven days by default) and refuses longer with a message the toast shows. */
const LINK_LIFETIMES = [
  { seconds: 3600, label: "1 hour" },
  { seconds: 86_400, label: "1 day" },
  { seconds: 7 * 86_400, label: "7 days" },
] as const;

const DEFAULT_LIFETIME: number = LINK_LIFETIMES[2].seconds;

function SignedLinkForm({ videoId, onCreated }: { videoId: string; onCreated: (link: MintedLink) => void }) {
  const create = useCreateShareLink(videoId);
  const form = useAppForm({
    defaultValues: { label: "", ttlSeconds: DEFAULT_LIFETIME },
    validators: { onSubmit: ShareLinkFormSchema },
    onSubmit: async ({ value }) => {
      const label = value.label.trim();
      try {
        const link = await create.mutateAsync({ ttlSeconds: value.ttlSeconds, ...(label ? { label } : {}) });
        onCreated({ token: link.token, playbackId: link.playbackId, expiresAt: link.expiresAt });
      } catch (error) {
        // The mutation already logged the failure and showed a toast.
        console.error("share link submit failed", error);
      }
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="label">
        {(field) => (
          <field.TextField
            label="Name (optional)"
            description="Shown in the list of links, so you know which one to revoke."
          />
        )}
      </form.AppField>
      <form.Field name="ttlSeconds">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="link-lifetime">Works for</FieldLabel>
            <NativeSelect
              id="link-lifetime"
              className="w-full"
              value={String(field.state.value)}
              onChange={(event) => {
                field.handleChange(Number(event.target.value));
              }}
            >
              {LINK_LIFETIMES.map((option) => (
                <NativeSelectOption key={option.seconds} value={String(option.seconds)}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
      </form.Field>
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Creating…">
            <Link01 />
            Create signed link
          </form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

/** The two links of a fresh signature: the only time the token can be read. */
function CreatedLinks({ link, onClose }: { link: MintedLink; onClose: () => void }) {
  const urls = buildShareLinks(env.VITE_APP_URL, link.playbackId);
  return (
    <SecretDialog
      open
      title="Signed links created"
      description={`Works until ${formatDateTime(link.expiresAt)}. Copy them now: they are shown only once.`}
      confirmLabel="I have saved them"
      onClose={onClose}
    >
      <CopyField id="signed-watch-link" label="Watch link" value={withToken(urls.watchUrl, link.token)} />
      <CopyField id="signed-embed-link" label="Embed link" value={withToken(urls.embedUrl, link.token)} />
    </SecretDialog>
  );
}

interface ShareDialogProps {
  video: VideoDetail;
  /** Who may watch; unknown while it loads. */
  access: ViewerAccess | undefined;
  /** Where the player is, in seconds. */
  currentTime: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Hands the video out: links and code, or for a video behind signed links, a new signed link. */
export function ShareDialog({ video, access, currentTime, open, onOpenChange }: ShareDialogProps) {
  const teammate = useCanEdit();
  const [minted, setMinted] = useState<MintedLink | null>(null);
  const signing = access === "token";
  const unready = video.status === "ready" ? null : "A signed link can be made once the video is ready.";
  const blocked = teammate
    ? unready
    : "Only people with a signed link can watch. Someone who can change videos can make one.";

  return (
    <>
      <Dialog open={open && access !== undefined} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share this video</DialogTitle>
            <DialogDescription>
              {signing && blocked !== null ? blocked : DESCRIPTIONS[access ?? "public"]}
            </DialogDescription>
          </DialogHeader>
          {signing && blocked === null ? (
            <SignedLinkForm
              videoId={video.id}
              onCreated={(link) => {
                setMinted(link);
                onOpenChange(false);
              }}
            />
          ) : null}
          {signing && blocked !== null ? (
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                }}
              >
                Close
              </Button>
            </DialogFooter>
          ) : null}
          {signing ? null : <Links video={video} currentTime={currentTime} />}
        </DialogContent>
      </Dialog>
      {minted ? (
        <CreatedLinks
          link={minted}
          onClose={() => {
            setMinted(null);
          }}
        />
      ) : null}
    </>
  );
}
