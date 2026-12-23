import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, UserRoundPlus } from "lucide-react";

import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarImage } from "@vidcastx/ui/components/avatar";
import { buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import { invitationsQueryOptions, membersQueryOptions } from "#app/features/members";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { initialsOf } from "#app/lib/initials";

const FACES = 6;

/** Who is in the organization, and the way to invite more people. */
export function MembersCard() {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const members = useQuery(membersQueryOptions(orgId));
  const invitations = useQuery({ ...invitationsQueryOptions(orgId), enabled: canManage });
  if (!members.data) return null;

  const people = members.data;
  const pending = invitations.data?.length ?? 0;
  const summary = [
    `${String(people.length)} ${people.length === 1 ? "member" : "members"}`,
    ...(pending > 0 ? [`${String(pending)} pending ${pending === 1 ? "invitation" : "invitations"}`] : []),
  ].join(" · ");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Members</CardTitle>
        {canManage ? (
          <CardAction>
            <Link to="/members" className={buttonVariants({ variant: "link", size: "sm", className: "h-auto px-0" })}>
              <UserRoundPlus />
              Invite
            </Link>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <AvatarGroup>
            {people.slice(0, FACES).map((member) => (
              <Avatar key={member.id} title={member.user.name}>
                {member.user.image ? <AvatarImage src={member.user.image} alt="" /> : null}
                <AvatarFallback>{initialsOf(member.user.name || member.user.email)}</AvatarFallback>
              </Avatar>
            ))}
            {people.length > FACES ? <AvatarGroupCount>+{people.length - FACES}</AvatarGroupCount> : null}
          </AvatarGroup>
          {canManage ? (
            <Link
              to="/members"
              aria-label="Invite a member"
              className="text-quaternary hover:text-foreground flex size-8 items-center justify-center rounded-full border border-dashed"
            >
              <Plus className="size-4" />
            </Link>
          ) : null}
        </div>
        <p className="text-muted-foreground text-sm">{summary}</p>
      </CardContent>
    </Card>
  );
}
