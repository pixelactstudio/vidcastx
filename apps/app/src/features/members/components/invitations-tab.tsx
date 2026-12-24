import { useQuery } from "@tanstack/react-query";
import { DotsVertical, Mail01, Send01, XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { Column } from "#app/components/data-table";
import type { FolderOption } from "#app/features/members/api/folder-access";
import type { OrgRole } from "#app/lib/permissions";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { Notice } from "#app/components/notice";
import { StatusBadge } from "#app/components/status-badge";
import { env } from "#app/env";
import { useCancelInvitation, useResendInvitation } from "#app/features/members/api/member-mutations";
import { invitationsQueryOptions } from "#app/features/members/api/member-queries";
import { folderLimitLabel } from "#app/features/members/utils/folder-label";
import { invitationLink, invitedFolderIds, isInvitationExpired } from "#app/features/members/utils/invitation";
import { ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { useActiveOrg } from "#app/features/organizations";
import { formatDate } from "#app/lib/format";
import { parseOrgRole } from "#app/lib/permissions";
import { useCopy } from "#app/lib/use-copy";

interface Row {
  id: string;
  email: string;
  role: OrgRole;
  expiresAt: Date;
  expired: boolean;
  /** Names of the folders the invitation is limited to; null for the whole library. */
  folders: string[] | null;
  folderIds: string[] | null;
  invitedBy: string | undefined;
}

interface Actions {
  resend: (row: Row) => void;
  cancel: (row: Row) => void;
  busy: boolean;
}

function roleLine(row: Row): string {
  return row.folders === null ? ROLE_LABELS[row.role] : `${ROLE_LABELS[row.role]} · ${folderLimitLabel(row.folders)}`;
}

function RowActions({ row, actions }: { row: Row; actions: Actions }) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex items-center justify-end gap-3">
      {row.expired ? (
        <Button
          variant="outline"
          size="xs"
          className="max-md:hidden"
          disabled={actions.busy}
          onClick={() => {
            actions.resend(row);
          }}
        >
          Invite again
        </Button>
      ) : (
        <Button
          variant="outline"
          size="xs"
          className="max-md:hidden"
          onClick={() => {
            void copy(invitationLink(env.VITE_APP_URL, row.id));
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${row.email}`} render={<Button variant="ghost" size="icon-sm" />}>
          <DotsVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={actions.busy}
            onClick={() => {
              actions.resend(row);
            }}
          >
            <Send01 />
            {row.expired ? "Invite again" : "Send again"}
          </DropdownMenuItem>
          {row.expired ? null : (
            <DropdownMenuItem
              className="md:hidden"
              onClick={() => {
                void copy(invitationLink(env.VITE_APP_URL, row.id));
              }}
            >
              Copy link
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={actions.busy}
            onClick={() => {
              actions.cancel(row);
            }}
          >
            <XClose />
            Cancel invitation
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function columns(actions: Actions): Column<Row>[] {
  return [
    {
      key: "email",
      header: "Email",
      cell: (row) => (
        <div className="flex items-center gap-3">
          <Mail01 aria-hidden className="text-icon size-5 shrink-0" />
          <div className="flex min-w-0 flex-col">
            <span className="text-foreground truncate font-medium">{row.email}</span>
            {row.invitedBy ? <span className="text-muted-foreground text-xs">Invited by {row.invitedBy}</span> : null}
          </div>
        </div>
      ),
    },
    { key: "role", header: "Role", cell: roleLine },
    {
      key: "until",
      header: "Valid until",
      cell: (row) => (row.expired ? <StatusBadge status="Expired" /> : formatDate(row.expiresAt)),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      cell: (row) => <RowActions row={row} actions={actions} />,
    },
  ];
}

/** Invitations nobody has accepted yet, with what they give and ways to send them again or cancel them. */
export function InvitationsTab({
  folders,
  emailDelivery,
  inviters,
}: {
  folders: FolderOption[];
  emailDelivery: "smtp" | "log";
  /** Member names by user ID, to say who invited. */
  inviters: ReadonlyMap<string, string>;
}) {
  const { id: orgId } = useActiveOrg();
  const invitations = useQuery(invitationsQueryOptions(orgId));
  const cancel = useCancelInvitation();
  const resend = useResendInvitation();

  if (invitations.isLoadingError) {
    return (
      <ErrorState
        title="The invitations could not be loaded"
        error={invitations.error}
        onRetry={() => {
          void invitations.refetch();
        }}
      />
    );
  }
  if (invitations.data?.length === 0) {
    return (
      <EmptyState
        icon={Mail01}
        title="No open invitations"
        description="An invitation stands here until the person accepts it. It is valid for 48 hours."
      />
    );
  }

  const rows: Row[] = (invitations.data ?? []).map((invitation) => {
    const limit = invitedFolderIds(invitation);
    const limited = limit === null ? null : folders.filter((folder) => limit.includes(folder.id));
    return {
      id: invitation.id,
      email: invitation.email,
      role: parseOrgRole(invitation.role) ?? "member",
      expiresAt: new Date(invitation.expiresAt),
      expired: isInvitationExpired(invitation.expiresAt),
      folders: limited?.map((folder) => folder.name) ?? null,
      // A folder deleted since would be refused; with none left they see nothing.
      folderIds: limited?.map((folder) => folder.id) ?? null,
      invitedBy: inviters.get(invitation.inviterId),
    };
  });
  const actions: Actions = {
    busy: cancel.isPending || resend.isPending,
    resend: (row) => {
      resend.mutate({ email: row.email, role: row.role, ...(row.folderIds ? { folderIds: row.folderIds } : {}) });
    },
    cancel: (row) => {
      cancel.mutate(row.id);
    },
  };

  return (
    <div className="flex flex-col gap-6">
      {emailDelivery === "log" ? (
        <Notice kind="warning" title="This server does not send email">
          Nobody has received an invitation. Copy each link and send it yourself.
        </Notice>
      ) : null}
      <DataTable
        label="Invitations"
        columns={columns(actions)}
        rows={rows}
        rowKey={(row) => row.id}
        loading={invitations.isPending ? 2 : undefined}
        phone={(row) => (
          <ListRow
            key={row.id}
            wrap
            title={row.email}
            description={
              row.expired
                ? `${roleLine(row)} · expired ${formatDate(row.expiresAt)}`
                : `${roleLine(row)} · until ${formatDate(row.expiresAt)}`
            }
            end={<RowActions row={row} actions={actions} />}
          />
        )}
      />
    </div>
  );
}
