// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { MembersPage } from "#app/features/members/components/members-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp, TEST_ORG } from "#app/test/render";

const AUTH = "/api/auth/organization";

interface MemberFixture {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
}

interface InvitationFixture {
  id: string;
  email: string;
  role: string;
}

const OWNER: MemberFixture = {
  id: "mem_owner",
  userId: "usr_owner",
  name: "Olivia Owner",
  email: "olivia@acme.test",
  role: "owner",
};
const ADMIN: MemberFixture = {
  id: "mem_admin",
  userId: "usr_admin",
  name: "Adam Admin",
  email: "adam@acme.test",
  role: "admin",
};
const MEMBER: MemberFixture = {
  id: "mem_member",
  userId: "usr_member",
  name: "Maya Member",
  email: "maya@acme.test",
  role: "member",
};

function memberRow({ id, userId, name, email, role }: MemberFixture) {
  return {
    id,
    organizationId: TEST_ORG.id,
    userId,
    role,
    createdAt: "2026-11-20T08:00:00.000Z",
    user: { id: userId, name, email, image: null },
  };
}

function invitationRow({ id, email, role }: InvitationFixture) {
  return {
    id,
    organizationId: TEST_ORG.id,
    email,
    role,
    status: "pending",
    inviterId: OWNER.userId,
    expiresAt: "2026-12-15T08:00:00.000Z",
    createdAt: "2026-12-08T08:00:00.000Z",
  };
}

/** A fake auth API whose member and invitation lists change as the page edits them. */
function fakeOrganizationServer(initialMembers: MemberFixture[], initialInvitations: InvitationFixture[] = []) {
  const members = [...initialMembers];
  const invitations = [...initialInvitations];
  const api = installFakeApi()
    .on("GET", `${AUTH}/list-members`, () =>
      reply({ members: members.map((member) => memberRow(member)), total: members.length }),
    )
    .on("GET", `${AUTH}/list-invitations`, () => reply(invitations.map((invitation) => invitationRow(invitation))))
    .on("POST", `${AUTH}/invite-member`, ({ body }) => {
      const input = z.object({ email: z.string(), role: z.string() }).parse(body);
      const invitation = { id: "inv_new", email: input.email, role: input.role };
      invitations.push(invitation);
      return reply(invitationRow(invitation));
    })
    .on("POST", `${AUTH}/cancel-invitation`, ({ body }) => {
      const { invitationId } = z.object({ invitationId: z.string() }).parse(body);
      const index = invitations.findIndex((invitation) => invitation.id === invitationId);
      invitations.splice(index, 1);
      return reply({ id: invitationId, status: "canceled" });
    })
    .on("POST", `${AUTH}/update-member-role`, ({ body }) => {
      const input = z.object({ memberId: z.string(), role: z.string() }).parse(body);
      const member = members.find((candidate) => candidate.id === input.memberId);
      if (member) member.role = input.role;
      return reply(memberRow(member ?? MEMBER));
    })
    .on("POST", `${AUTH}/remove-member`, ({ body }) => {
      const { memberIdOrEmail } = z.object({ memberIdOrEmail: z.string() }).parse(body);
      const index = members.findIndex((member) => member.id === memberIdOrEmail);
      const [removed] = members.splice(index, 1);
      return reply({ member: memberRow(removed ?? MEMBER) });
    });
  return api;
}

describe("Members page", () => {
  test("lists members with their roles and marks the signed-in user", async () => {
    fakeOrganizationServer([OWNER, ADMIN, MEMBER]);
    await renderInApp(<MembersPage currentUserId={ADMIN.userId} />, { role: "admin" });

    const own = within(await screen.findByRole("row", { name: /Adam Admin/ }));
    expect(own.getByText("(you)")).toBeVisible();
    expect(own.getByText("adam@acme.test")).toBeVisible();
    expect(within(screen.getByRole("row", { name: /Olivia Owner/ })).getByText("Owner")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Role of Maya Member" })).toHaveValue("member");
  });

  test("lets an admin manage members but not owners or themselves", async () => {
    fakeOrganizationServer([OWNER, ADMIN, MEMBER]);
    await renderInApp(<MembersPage currentUserId={ADMIN.userId} />, { role: "admin" });
    await screen.findByRole("row", { name: /Maya Member/ });

    expect(
      within(screen.getByRole("row", { name: /Maya Member/ })).getByRole("button", { name: "Remove" }),
    ).toBeVisible();
    expect(within(screen.getByRole("row", { name: /Olivia Owner/ })).queryByRole("button")).not.toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Adam Admin/ })).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Role of Olivia Owner" })).not.toBeInTheDocument();
  });

  test("offers an admin only the roles up to their own", async () => {
    fakeOrganizationServer([OWNER, ADMIN, MEMBER]);
    await renderInApp(<MembersPage currentUserId={ADMIN.userId} />, { role: "admin" });

    const select = await screen.findByRole("combobox", { name: "Role of Maya Member" });

    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Member", "Admin"]);
  });

  test("shows a plain member the list without any controls", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    await renderInApp(<MembersPage currentUserId={MEMBER.userId} />, { role: "member" });

    await screen.findByRole("row", { name: /Olivia Owner/ });
    expect(screen.queryByRole("button", { name: "Invite" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(api.requestsTo("GET", `${AUTH}/list-invitations`)).toHaveLength(0);
  });

  test("changes a member's role", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} />, { role: "owner" });

    await user.selectOptions(await screen.findByRole("combobox", { name: "Role of Maya Member" }), "Admin");

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/update-member-role`).map((request) => request.body)).toEqual([
        { memberId: MEMBER.id, role: "admin", organizationId: TEST_ORG.id },
      ]);
    });
    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: "Role of Maya Member" })).toHaveValue("admin");
    });
  });

  test("removes a member after confirmation", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} />, { role: "owner" });

    await user.click(
      within(await screen.findByRole("row", { name: /Maya Member/ })).getByRole("button", { name: "Remove" }),
    );
    const confirm = await screen.findByRole("alertdialog", { name: "Remove this member?" });
    expect(within(confirm).getByText(/Maya Member loses access/)).toBeVisible();
    await user.click(within(confirm).getByRole("button", { name: "Remove member" }));

    await waitFor(() => {
      expect(screen.queryByRole("row", { name: /Maya Member/ })).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${AUTH}/remove-member`).map((request) => request.body)).toEqual([
      { memberIdOrEmail: MEMBER.id, organizationId: TEST_ORG.id },
    ]);
  });

  test("invites someone by email with a role and lists the pending invitation", async () => {
    const api = fakeOrganizationServer([OWNER]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} />, { role: "owner" });
    await screen.findByRole("row", { name: /Olivia Owner/ });

    await user.click(screen.getByRole("button", { name: "Invite" }));
    const dialog = await screen.findByRole("dialog", { name: "Invite a member" });
    await user.type(within(dialog).getByLabelText("Email"), "  new.hire@acme.test ");
    await user.selectOptions(within(dialog).getByLabelText("Role"), "Admin");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${AUTH}/invite-member`).map((request) => request.body)).toEqual([
      { email: "new.hire@acme.test", role: "admin", organizationId: TEST_ORG.id },
    ]);
    const pending = within(await screen.findByRole("region", { name: "Pending invitations" }));
    expect(within(pending.getByRole("row", { name: /new\.hire@acme\.test/ })).getByText("Admin")).toBeVisible();
  });

  test("rejects an invitation without a valid email before asking the API", async () => {
    const api = fakeOrganizationServer([OWNER]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} />, { role: "owner" });
    await screen.findByRole("row", { name: /Olivia Owner/ });

    await user.click(screen.getByRole("button", { name: "Invite" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByText("Enter an email address")).toBeVisible();

    await user.type(within(dialog).getByLabelText("Email"), "not-an-email");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByText("Enter a valid email address")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/invite-member`)).toHaveLength(0);
  });

  test("cancels a pending invitation", async () => {
    const api = fakeOrganizationServer([OWNER], [{ id: "inv_1", email: "pending@acme.test", role: "member" }]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} />, { role: "owner" });

    const pending = within(await screen.findByRole("region", { name: "Pending invitations" }));
    expect(pending.getByText("Dec 15, 2026")).toBeVisible();
    await user.click(pending.getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Pending invitations" })).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${AUTH}/cancel-invitation`).map((request) => request.body)).toEqual([
      { invitationId: "inv_1" },
    ]);
  });
});
