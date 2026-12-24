import { useState } from "react";
import { Link01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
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
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { MintedLink, VideoDetail, VideoViewerSettings } from "#app/features/videos/types";
import { CopyField } from "#app/components/copy-field";
import { DialogCancel } from "#app/components/dialog-parts";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { SecretDialog } from "#app/components/secret-dialog";
import { ShareFields } from "#app/components/share-fields";
import { env } from "#app/env";
import { useCanEdit } from "#app/features/organizations";
import { useCreateShareLink } from "#app/features/videos/api/video-mutations";
import { ShareLinkFormSchema } from "#app/features/videos/validator/share-link-schema";
import { formatDateTime } from "#app/lib/format";
import { buildShareLinks, withToken } from "#app/lib/share-links";

export type ViewerAccess = "public" | VideoViewerSettings["access"];

const DESCRIPTIONS = {
  public: "Send the link, or embed the video on your own site.",
  password: "Send the link and the password. Viewers type it on the watch page or in the embed.",
  members: "Only signed-in members of this organization can watch from these.",
  token:
    "It is private. Make a signed link for one person or group. The link stops working when it expires, or when you revoke it.",
} as const satisfies Record<ViewerAccess, string>;

/** The link, the code to embed it and the playback ID, for a video that needs no signature. */
function Links({ video, currentTime }: { video: VideoDetail; currentTime: number }) {
  return (
    <DialogBody>
      <ShareFields playbackId={video.playbackId} video={video} currentTime={currentTime} playerTicks />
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
  /** Why it is not known who may watch, when asking failed. */
  accessError?: unknown;
  onRetryAccess?: () => void;
  /** Where the player is, in seconds. */
  currentTime: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Hands the video out: links and code, or for a video behind signed links, a new signed link. */
export function ShareDialog({
  video,
  access,
  accessError = null,
  onRetryAccess,
  currentTime,
  open,
  onOpenChange,
}: ShareDialogProps) {
  const teammate = useCanEdit();
  const [minted, setMinted] = useState<MintedLink | null>(null);
  const signing = access === "token";
  const unready = video.status === "ready" ? null : "A signed link can be made once the video is ready.";
  const blocked = teammate
    ? unready
    : "Only people with a signed link can watch. Someone who can change videos can make one.";
  let description = "How to share it depends on who may watch it.";
  if (access !== undefined) description = signing && blocked !== null ? blocked : DESCRIPTIONS[access];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share this video</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {access === undefined && accessError === null ? (
            <Skeleton role="status" aria-label="Loading who may watch" className="h-24 w-full" />
          ) : null}
          {access === undefined && accessError !== null ? (
            <ErrorState
              title="Could not load who may watch"
              description="The server did not answer."
              error={accessError}
              onRetry={onRetryAccess}
            />
          ) : null}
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
          {signing || access === undefined ? null : <Links video={video} currentTime={currentTime} />}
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
