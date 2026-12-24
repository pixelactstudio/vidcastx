import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { Column } from "#app/components/data-table";
import type { ShareLink, VideoDetail } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { DataTable } from "#app/components/data-table";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { useActiveOrg } from "#app/features/organizations";
import { useRevokeShareLinks } from "#app/features/videos/api/video-mutations";
import { shareLinksQueryOptions } from "#app/features/videos/api/video-queries";
import { ShareDialog } from "#app/features/videos/components/share-dialog";

/** How many links show before "Show all". */
const FIRST_LINKS = 5;

const linkName = (link: ShareLink) => link.label ?? "Unlabelled link";

/** The signed links handed out that have not expired: make one, see who has one, take one back (WEB-31). */
export function SignedLinks({ video }: { video: VideoDetail }) {
  const { id: orgId } = useActiveOrg();
  const links = useQuery(shareLinksQueryOptions(orgId, video.id));
  const revoke = useRevokeShareLinks(video.id);
  const [creating, setCreating] = useState(false);
  // A link to revoke, or "all".
  const [revoking, setRevoking] = useState<ShareLink | "all" | null>(null);
  const [all, setAll] = useState(false);
  const rows = links.data ?? [];
  const active = rows.filter((link) => link.revokedAt === null).length;

  const state = (link: ShareLink) =>
    link.revokedAt ? (
      <StatusBadge status="Revoked" />
    ) : (
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:h-11"
        aria-label={`Revoke ${linkName(link)}`}
        onClick={() => {
          setRevoking(link);
        }}
      >
        Revoke
      </Button>
    );

  const columns: Column<ShareLink>[] = [
    {
      key: "name",
      header: "Name",
      className: "w-full max-w-0",
      cell: (link) => <span className="text-foreground block truncate font-medium">{linkName(link)}</span>,
    },
    { key: "by", header: "Made by", className: "whitespace-nowrap", cell: (link) => link.createdBy?.name ?? "–" },
    {
      key: "expires",
      header: "Expires",
      className: "whitespace-nowrap",
      cell: (link) => <LocalDate value={link.expiresAt} />,
    },
    { key: "revoke", header: <span className="sr-only">Revoke</span>, className: "text-right", cell: state },
  ];

  return (
    <Section
      title="Links handed out"
      count={rows.length > 0 ? rows.length : undefined}
      actions={
        <>
          {active > 1 ? (
            <Button
              variant="ghost"
              onClick={() => {
                setRevoking("all");
              }}
            >
              Revoke all
            </Button>
          ) : null}
          <Button
            variant="outline"
            disabled={video.status !== "ready"}
            onClick={() => {
              setCreating(true);
            }}
          >
            <Link01 />
            New signed link
          </Button>
        </>
      }
    >
      {links.isLoadingError ? (
        <ErrorState
          title="Could not load the share links"
          error={links.error}
          onRetry={() => {
            void links.refetch();
          }}
        />
      ) : null}
      {links.data?.length === 0 ? (
        <p className="text-muted-foreground text-sm">No links yet. Nobody outside the organization can watch.</p>
      ) : null}
      {links.isPending || rows.length > 0 ? (
        <DataTable
          label="Links handed out"
          columns={columns}
          rows={all ? rows : rows.slice(0, FIRST_LINKS)}
          rowKey={(link) => link.id}
          loading={links.isPending ? 2 : undefined}
          phone={(link) => (
            <ListRow
              key={link.id}
              title={linkName(link)}
              description={
                <>
                  Expires <LocalDate value={link.expiresAt} />
                  {link.createdBy ? ` · by ${link.createdBy.name}` : ""}
                </>
              }
              end={state(link)}
            />
          )}
        />
      ) : null}
      {rows.length > FIRST_LINKS && !all ? (
        <Button
          variant="outline"
          className="self-center"
          onClick={() => {
            setAll(true);
          }}
        >
          Show all {rows.length} links
        </Button>
      ) : null}
      <ShareDialog video={video} access="token" currentTime={0} open={creating} onOpenChange={setCreating} />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title={revoking === "all" ? "Revoke every link?" : "Revoke this link?"}
        description={
          revoking === "all"
            ? `The ${String(active)} links of this video that still work stop working right away. This cannot be undone.`
            : `“${revoking ? linkName(revoking) : ""}” stops working right away. This cannot be undone.`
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
    </Section>
  );
}
