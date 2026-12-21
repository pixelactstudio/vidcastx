import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { FolderOption } from "#app/features/members/api/folder-access";
import { CopyButton } from "#app/components/copy-button";
import { env } from "#app/env";
import { useCancelInvitation, useResendInvitation } from "#app/features/members/api/member-mutations";
import { invitationsQueryOptions } from "#app/features/members/api/member-queries";
import { folderLimitLabel } from "#app/features/members/utils/folder-label";
import {
  expiresIn,
  invitationLink,
  invitedFolderIds,
  isInvitationExpired,
} from "#app/features/members/utils/invitation";
import { ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { useActiveOrg } from "#app/features/organizations";
import { parseOrgRole } from "#app/lib/permissions";

interface PendingInvitationsProps {
  /** The organization's folders, to name an invitation's limit. */
  folders: FolderOption[];
  /** Member names by user ID, to say who invited. */
  inviters: ReadonlyMap<string, string>;
}

/** Invitations nobody has accepted yet, with what they give and ways to send them again or revoke them. */
export function PendingInvitations({ folders, inviters }: PendingInvitationsProps) {
  const { id: orgId } = useActiveOrg();
  const invitations = useQuery(invitationsQueryOptions(orgId));
  const cancel = useCancelInvitation();
  const resend = useResendInvitation();
  const [now] = useState(() => Date.now());
  if (!invitations.data || invitations.data.length === 0) return null;

  return (
    <section className="flex flex-col gap-3" aria-label="Pending invitations">
      <h2 className="text-base font-semibold">Pending invitations</h2>
      <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Folders</TableHead>
              <TableHead className="hidden md:table-cell">Invited by</TableHead>
              <TableHead className="hidden sm:table-cell">Expires</TableHead>
              <TableHead className="w-0">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invitations.data.map((invitation) => {
              const expired = isInvitationExpired(invitation.expiresAt);
              const role = parseOrgRole(invitation.role) ?? "member";
              const limit = invitedFolderIds(invitation);
              const limited = limit === null ? null : folders.filter((folder) => limit.includes(folder.id));
              return (
                <TableRow key={invitation.id}>
                  <TableCell className="max-w-56 truncate font-medium">{invitation.email}</TableCell>
                  <TableCell>{ROLE_LABELS[role]}</TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell">
                    {folderLimitLabel(limited?.map((folder) => folder.name) ?? null)}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell">
                    {inviters.get(invitation.inviterId) ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden sm:table-cell">
                    {expired ? <span className="text-warning">Expired</span> : expiresIn(invitation.expiresAt, now)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {expired ? null : (
                        <CopyButton value={invitationLink(env.VITE_APP_URL, invitation.id)} label="Copy link" />
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={resend.isPending}
                        onClick={() => {
                          resend.mutate({
                            email: invitation.email,
                            role,
                            // A folder deleted since would be refused; with none left they see nothing.
                            ...(limited ? { folderIds: limited.map((folder) => folder.id) } : {}),
                          });
                        }}
                      >
                        {expired ? "Re-invite" : "Resend"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={cancel.isPending}
                        onClick={() => {
                          cancel.mutate(invitation.id);
                        }}
                      >
                        Revoke
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
