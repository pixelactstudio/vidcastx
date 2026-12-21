import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link2, Ban } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { ShareLink, VideoDetail } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { EmbedSnippets } from "#app/components/embed-snippets";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { LocalDate } from "#app/components/local-date";
import { Spinner } from "#app/components/spinner";
import { env } from "#app/env";
import { useActiveOrg } from "#app/features/organizations";
import { useCreateShareLink, useRevokeShareLinks } from "#app/features/videos/api/video-mutations";
import { shareLinksQueryOptions } from "#app/features/videos/api/video-queries";
import { ShareLinkFormSchema } from "#app/features/videos/validator/share-link-schema";
import { formatDateTime } from "#app/lib/format";
import { buildShareLinks, withToken } from "#app/lib/share-links";

/** How long a signed link plays. The API caps a token at PLAYBACK_TOKEN_MAX_TTL_SECONDS (seven days by default) and refuses longer with a message the toast shows. */
const LINK_LIFETIMES = [
  { seconds: 3600, label: "1 hour" },
  { seconds: 86_400, label: "1 day" },
  { seconds: 7 * 86_400, label: "7 days" },
] as const;

const DEFAULT_LIFETIME: number = LINK_LIFETIMES[1].seconds;

/** A link's token, which only its creation returns, with the URLs that carry it. */
interface MintedLink {
  token: string;
  playbackId: string;
  expiresAt: Date | string;
}

/** Creates a share link and shows the watch and embed links that carry its token, once. */
function CreateSignedLink({ videoId }: { videoId: string }) {
  const create = useCreateShareLink(videoId);
  const [minted, setMinted] = useState<MintedLink | null>(null);
  const form = useAppForm({
    defaultValues: { label: "", ttlSeconds: DEFAULT_LIFETIME },
    validators: { onSubmit: ShareLinkFormSchema },
    onSubmit: async ({ value }) => {
      const label = value.label.trim();
      try {
        const link = await create.mutateAsync({ ttlSeconds: value.ttlSeconds, ...(label ? { label } : {}) });
        setMinted({ token: link.token, playbackId: link.playbackId, expiresAt: link.expiresAt });
        form.reset();
      } catch (error) {
        // The mutation already logged the failure and showed a toast.
        console.error("share link submit failed", error);
      }
    },
  });
  const urls = minted ? buildShareLinks(env.VITE_APP_URL, minted.playbackId) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">Signed link</span>
        <p className="text-muted-foreground text-sm">
          Share this private video with someone outside the organization. The link stops working when it expires or when
          you revoke it.
        </p>
      </div>
      <form
        className="flex flex-col gap-2"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="label">
          {(field) => <field.TextField label="Label (optional)" placeholder="Acme review" />}
        </form.AppField>
        <div className="flex items-end gap-2">
          <form.Field name="ttlSeconds">
            {(field) => (
              <Field className="w-32">
                <FieldLabel htmlFor="link-lifetime">Expires after</FieldLabel>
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
          <Button type="submit" variant="outline" disabled={create.isPending}>
            {create.isPending ? <Spinner /> : <Link2 />}
            {minted ? "Create another" : "Create signed link"}
          </Button>
        </div>
      </form>
      {minted && urls ? (
        <div className="flex flex-col gap-3">
          <CopyField id="signed-watch-link" label="Signed watch link" value={withToken(urls.watchUrl, minted.token)} />
          <CopyField id="signed-embed-link" label="Signed embed URL" value={withToken(urls.embedUrl, minted.token)} />
          <p className="text-muted-foreground text-sm">
            Works until {formatDateTime(minted.expiresAt)}. Copy it now: the link is shown only once.
          </p>
        </div>
      ) : null}
    </div>
  );
}

const linkName = (link: ShareLink) => link.label ?? "Unlabelled link";

function ShareLinkRow({ link, onRevoke }: { link: ShareLink; onRevoke: (link: ShareLink) => void }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm">{linkName(link)}</span>
        <span className="text-muted-foreground text-sm">
          {link.createdBy ? `${link.createdBy.name} · ` : ""}
          Expires <LocalDate value={link.expiresAt} />
        </span>
      </div>
      {link.revokedAt ? (
        <Badge variant="outline">Revoked</Badge>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Revoke ${linkName(link)}`}
          onClick={() => {
            onRevoke(link);
          }}
        >
          Revoke
        </Button>
      )}
    </li>
  );
}

/** The links handed out so far that have not expired, to revoke one or all of them (WEB-31). */
function ShareLinkList({ videoId }: { videoId: string }) {
  const { id: orgId } = useActiveOrg();
  const links = useQuery(shareLinksQueryOptions(orgId, videoId));
  const revoke = useRevokeShareLinks(videoId);
  // A link to revoke, or "all".
  const [revoking, setRevoking] = useState<ShareLink | "all" | null>(null);
  const active = links.data?.filter((link) => link.revokedAt === null) ?? [];

  if (links.isPending) return <Skeleton className="h-12 w-full" />;
  if (links.isError) {
    return (
      <ErrorState
        title="Could not load the share links"
        error={links.error}
        onRetry={() => {
          void links.refetch();
        }}
      />
    );
  }
  if (links.data.length === 0) return null;

  return (
    <section aria-label="Share links" className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Links handed out</span>
        {active.length > 1 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setRevoking("all");
            }}
          >
            Revoke all
          </Button>
        ) : null}
      </div>
      <ul className="divide-y">
        {links.data.map((link) => (
          <ShareLinkRow key={link.id} link={link} onRevoke={setRevoking} />
        ))}
      </ul>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        icon={Ban}
        title={revoking === "all" ? "Revoke every link?" : "Revoke this link?"}
        description={
          revoking === "all"
            ? `The ${String(active.length)} links of this video stop working right away. This cannot be undone.`
            : `"${revoking ? linkName(revoking) : ""}" stops working right away. This cannot be undone.`
        }
        confirmLabel={revoking === "all" ? "Revoke all" : "Revoke link"}
        destructive
        pending={revoke.isPending}
        onConfirm={() => {
          if (revoking === null) return;
          revoke.mutate(revoking === "all" ? null : revoking.id, {
            onSuccess: () => {
              setRevoking(null);
            },
          });
        }}
      />
    </section>
  );
}

export function ShareCard({ video }: { video: VideoDetail }) {
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, video.playbackId);
  const isPublic = video.visibility === "public";
  const canShareSigned = !isPublic && !video.deletedAt && video.status === "ready";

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
        {canShareSigned ? (
          <div className="flex flex-col gap-4 border-t pt-4">
            <CreateSignedLink videoId={video.id} />
            <ShareLinkList videoId={video.id} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
