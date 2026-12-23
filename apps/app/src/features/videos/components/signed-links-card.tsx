import type { Ref } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, Lock, Plus } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { MintedLink, ShareLink } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { LocalDate } from "#app/components/local-date";
import { useActiveOrg } from "#app/features/organizations";
import { useCreateShareLink, useRevokeShareLinks } from "#app/features/videos/api/video-mutations";
import { shareLinksQueryOptions } from "#app/features/videos/api/video-queries";
import { ShareLinkFormSchema } from "#app/features/videos/validator/share-link-schema";

/** How long a signed link plays. The API caps a token at PLAYBACK_TOKEN_MAX_TTL_SECONDS (seven days by default) and refuses longer with a message the toast shows. */
const LINK_LIFETIMES = [
  { seconds: 3600, label: "1 hour" },
  { seconds: 86_400, label: "1 day" },
  { seconds: 7 * 86_400, label: "7 days" },
] as const;

const DEFAULT_LIFETIME: number = LINK_LIFETIMES[1].seconds;

const linkName = (link: ShareLink) => link.label ?? "Unlabelled link";

function CreateLinkForm({ videoId, onCreated }: { videoId: string; onCreated: (link: MintedLink) => void }) {
  const create = useCreateShareLink(videoId);
  const form = useAppForm({
    defaultValues: { label: "", ttlSeconds: DEFAULT_LIFETIME },
    validators: { onSubmit: ShareLinkFormSchema },
    onSubmit: async ({ value }) => {
      const label = value.label.trim();
      try {
        const link = await create.mutateAsync({ ttlSeconds: value.ttlSeconds, ...(label ? { label } : {}) });
        onCreated({ token: link.token, playbackId: link.playbackId, expiresAt: link.expiresAt });
        form.reset();
      } catch (error) {
        // The mutation already logged the failure and showed a toast.
        console.error("share link submit failed", error);
      }
    },
  });

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="min-w-48 flex-1">
        <form.AppField name="label">
          {(field) => <field.TextField label="Label (optional)" placeholder="e.g. Acme review" />}
        </form.AppField>
      </div>
      <form.Field name="ttlSeconds">
        {(field) => (
          <Field className="w-36">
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
      <form.AppForm>
        <form.SubmitButton pendingLabel="Creating...">
          <Plus />
          Create link
        </form.SubmitButton>
      </form.AppForm>
    </form>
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
    <section aria-label="Links handed out" className="flex flex-col gap-1">
      <div className="flex min-h-8 items-center justify-between">
        <span className="text-muted-foreground text-xs font-medium">Links handed out</span>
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
          <li key={link.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <Lock aria-hidden className="text-quaternary size-4 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-sm font-medium">{linkName(link)}</span>
              <span className="text-muted-foreground text-xs">
                Expires <LocalDate value={link.expiresAt} />
                {link.createdBy ? ` · by ${link.createdBy.name}` : ""}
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
                  setRevoking(link);
                }}
              >
                Revoke
              </Button>
            )}
          </li>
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

interface SignedLinksCardProps {
  videoId: string;
  onCreated: (link: MintedLink) => void;
  ref?: Ref<HTMLDivElement>;
}

/** Short-lived links to a private video: make one, see who has one, take one back. */
export function SignedLinksCard({ videoId, onCreated, ref }: SignedLinksCardProps) {
  return (
    <Card ref={ref}>
      <CardHeader>
        <CardTitle>Signed links</CardTitle>
        <CardDescription>
          Short-lived links for paid or private viewers. Your server can mint the same tokens with a signing key.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CreateLinkForm videoId={videoId} onCreated={onCreated} />
        <ShareLinkList videoId={videoId} />
      </CardContent>
    </Card>
  );
}
