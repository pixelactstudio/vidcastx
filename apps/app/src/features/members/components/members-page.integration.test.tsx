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
  expiresAt?: string;
}

const LIVE_UNTIL = "2099-12-15T08:00:00.000Z";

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

function invitationRow({ id, email, role, expiresAt = LIVE_UNTIL }: InvitationFixture) {
  return {
    id,
    organizationId: TEST_ORG.id,
    email,
    role,
    status: "pending",
    inviterId: OWNER.userId,
    expiresAt,
    createdAt: "2026-12-08T08:00:00.000Z",
  };
}

/** A fake auth API whose member and invitation lists change as the page edits them. */
const FOLDERS = [
  { id: "fld_brand", name: "Brand", parentId: null },
  { id: "fld_launch", name: "Launch", parentId: "fld_brand" },
];

function fakeOrganizationServer(initialMembers: MemberFixture[], initialInvitations: InvitationFixture[] = []) {
  // Copies: a role change must not leak into the shared fixtures and the tests after it.
  const members = initialMembers.map((member) => ({ ...member }));
  const invitations = [...initialInvitations];
  const api = installFakeApi()
    .on("GET", "/api/v1/folder-access", () =>
      reply({
        members: members
          .filter((member) => member.role === "member" || member.role === "viewer")
          .map(({ userId, name, email, role }) => ({ userId, name, email, role, restricted: false, folders: [] })),
        folders: FOLDERS,
      }),
    )
    .on("GET", "/api/v1/organization/two-factor", () =>
      reply({
        members: members.map((member) => ({ userId: member.userId, twoFactorEnabled: member.role === "owner" })),
      }),
    )
    .on("GET", `${AUTH}/list-members`, () =>
      reply({ members: members.map((member) => memberRow(member)), total: members.length }),
    )
    .on("GET", `${AUTH}/list-invitations`, () => reply(invitations.map((invitation) => invitationRow(invitation))))
    .on("POST", `${AUTH}/invite-member`, ({ body }) => {
      const input = z.object({ email: z.string(), role: z.string() }).parse(body);
      const existing = invitations.findIndex((invitation) => invitation.email === input.email);
      if (existing !== -1) invitations.splice(existing, 1);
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
    await renderInApp(<MembersPage currentUserId={ADMIN.userId} emailDelivery="smtp" />, { role: "admin" });

    const own = within(await screen.findByRole("row", { name: /Adam Admin/ }));
    expect(own.getByText("(you)")).toBeVisible();
    expect(own.getByText("adam@acme.test")).toBeVisible();
    expect(within(screen.getByRole("row", { name: /Olivia Owner/ })).getByText("Owner")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Role of Maya Member" })).toHaveValue("member");
  });

  test("lets an admin manage members but not owners or themselves", async () => {
    fakeOrganizationServer([OWNER, ADMIN, MEMBER]);
    await renderInApp(<MembersPage currentUserId={ADMIN.userId} emailDelivery="smtp" />, { role: "admin" });
    await screen.findByRole("row", { name: /Maya Member/ });

    expect(
      within(screen.getByRole("row", { name: /Maya Member/ })).getByRole("button", {
        name: "Actions for Maya Member",
      }),
    ).toBeVisible();
    expect(within(screen.getByRole("row", { name: /Olivia Owner/ })).queryByRole("button")).not.toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Adam Admin/ })).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Role of Olivia Owner" })).not.toBeInTheDocument();
  });

  test("offers an admin only the roles up to their own", async () => {
    fakeOrganizationServer([OWNER, ADMIN, MEMBER]);
    await renderInApp(<MembersPage currentUserId={ADMIN.userId} emailDelivery="smtp" />, { role: "admin" });

    const select = await screen.findByRole("combobox", { name: "Role of Maya Member" });

    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Viewer", "Member", "Admin"]);
  });

  test("shows a plain member the list without any controls", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    await renderInApp(<MembersPage currentUserId={MEMBER.userId} emailDelivery="smtp" />, { role: "member" });

    await screen.findByRole("row", { name: /Olivia Owner/ });
    expect(screen.queryByRole("button", { name: "Invite member" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Role of/ })).not.toBeInTheDocument();
    expect(api.requestsTo("GET", `${AUTH}/list-invitations`)).toHaveLength(0);
  });

  test("changes a member's role", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });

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
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });

    await user.click(
      within(await screen.findByRole("row", { name: /Maya Member/ })).getByRole("button", {
        name: "Actions for Maya Member",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Remove from organization" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Remove Maya Member?" });
    expect(within(confirm).getByText(/lose access to this organization/)).toBeVisible();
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
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });
    await screen.findByRole("row", { name: /Olivia Owner/ });

    await user.click(screen.getByRole("button", { name: "Invite member" }));
    const dialog = await screen.findByRole("dialog", { name: "Invite a member" });
    await user.type(within(dialog).getByLabelText("Email"), "  new.hire@acme.test ");
    await user.selectOptions(within(dialog).getByLabelText("Role"), "Admin");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));

    expect(await within(dialog).findByText(/We emailed new\.hire@acme\.test/)).toBeVisible();
    expect(within(dialog).getByRole("textbox", { name: "Invitation link" })).toHaveValue(
      "http://localhost:4000/accept-invitation/inv_new",
    );
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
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
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });
    await screen.findByRole("row", { name: /Olivia Owner/ });

    await user.click(screen.getByRole("button", { name: "Invite member" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByText("Enter an email address")).toBeVisible();

    await user.type(within(dialog).getByLabelText("Email"), "not-an-email");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByText("Enter a valid email address")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/invite-member`)).toHaveLength(0);
  });

  test("revokes a pending invitation", async () => {
    const api = fakeOrganizationServer([OWNER], [{ id: "inv_1", email: "pending@acme.test", role: "member" }]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });

    const pending = within(await screen.findByRole("region", { name: "Pending invitations" }));
    expect(pending.getByText(/^in \d+ days$/)).toBeVisible();
    await user.click(pending.getByRole("button", { name: "Revoke" }));

    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Pending invitations" })).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${AUTH}/cancel-invitation`).map((request) => request.body)).toEqual([
      { invitationId: "inv_1" },
    ]);
  });

  test("without email on the server, says so and gives the invitation link to send by hand", async () => {
    fakeOrganizationServer([OWNER]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="log" />, {
      role: "owner",
    });
    expect(await screen.findByText(/This server has no email set up, so invitations are not emailed/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Invite member" }));
    const dialog = await screen.findByRole("dialog", { name: "Invite a member" });
    await user.type(within(dialog).getByLabelText("Email"), "new.hire@acme.test");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));

    expect(await within(dialog).findByText(/new\.hire@acme\.test got no email/)).toBeVisible();
    expect(within(dialog).getByRole("textbox", { name: "Invitation link" })).toHaveValue(
      "http://localhost:4000/accept-invitation/inv_new",
    );
  });

  test("describes the role being handed out", async () => {
    fakeOrganizationServer([OWNER]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });
    await screen.findByRole("row", { name: /Olivia Owner/ });
    await user.click(screen.getByRole("button", { name: "Invite member" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText(/uploads and edits videos/)).toBeVisible();
    await user.selectOptions(within(dialog).getByLabelText("Role"), "Owner");
    expect(within(dialog).getByText(/can delete the organization/)).toBeVisible();
  });

  test("resends a pending invitation and offers its link", async () => {
    const api = fakeOrganizationServer([OWNER], [{ id: "inv_1", email: "pending@acme.test", role: "admin" }]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });

    const pending = within(await screen.findByRole("region", { name: "Pending invitations" }));
    expect(pending.getByRole("button", { name: "Copy link" })).toBeVisible();
    await user.click(pending.getByRole("button", { name: "Resend" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/invite-member`).map((request) => request.body)).toEqual([
        { email: "pending@acme.test", role: "admin", organizationId: TEST_ORG.id, resend: true },
      ]);
    });
  });

  test("labels an expired invitation and re-invites the same address", async () => {
    const api = fakeOrganizationServer(
      [OWNER],
      [{ id: "inv_old", email: "late@acme.test", role: "member", expiresAt: "2020-01-01T00:00:00.000Z" }],
    );
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });

    const pending = within(await screen.findByRole("region", { name: "Pending invitations" }));
    const row = within(pending.getByRole("row", { name: /late@acme\.test/ }));
    expect(row.getByText("Expired")).toBeVisible();
    expect(row.queryByRole("button", { name: "Copy link" })).not.toBeInTheDocument();
    await user.click(row.getByRole("button", { name: "Re-invite" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/invite-member`).map((request) => request.body)).toEqual([
        { email: "late@acme.test", role: "member", organizationId: TEST_ORG.id, resend: true },
      ]);
    });
    await waitFor(() => {
      expect(pending.queryByText("Expired")).not.toBeInTheDocument();
    });
  });

  test("limits a member to chosen folders", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]).on("PUT", "/api/v1/folder-access/:userId", ({ body }) =>
      reply({
        userId: MEMBER.userId,
        name: MEMBER.name,
        email: MEMBER.email,
        role: "member",
        folders: [{ id: "fld_launch", name: "Launch" }],
        ...z.object({ restricted: z.boolean() }).parse(body),
      }),
    );
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });

    // The button needs both the member list and the folder access, two requests.
    const row = within(await screen.findByRole("row", { name: /Maya Member/ }));
    await user.click(await row.findByRole("button", { name: "Folder access of Maya Member" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Folder access for Maya Member" }));
    await user.click(dialog.getByRole("switch", { name: "Limit to chosen folders" }));
    await user.click(dialog.getByRole("checkbox", { name: "Launch" }));
    await user.click(dialog.getByRole("button", { name: "Save access" }));

    await waitFor(() => {
      expect(api.requestsTo("PUT", "/api/v1/folder-access/:userId").map((request) => request.path)).toEqual([
        `/api/v1/folder-access/${MEMBER.userId}`,
      ]);
    });
    expect(api.requestsTo("PUT", "/api/v1/folder-access/:userId")[0]?.body).toEqual({
      restricted: true,
      folderIds: ["fld_launch"],
    });
  });

  test("invites a viewer limited to chosen folders", async () => {
    const api = fakeOrganizationServer([OWNER]);
    const { user } = await renderInApp(<MembersPage currentUserId={OWNER.userId} emailDelivery="smtp" />, {
      role: "owner",
    });
    await screen.findByRole("row", { name: /Olivia Owner/ });

    await user.click(screen.getByRole("button", { name: "Invite member" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Invite a member" }));
    await user.type(dialog.getByLabelText("Email"), "sam@acme.test");
    await user.selectOptions(dialog.getByLabelText("Role"), "Viewer");
    await user.click(dialog.getByRole("switch", { name: "Limit to chosen folders" }));
    await user.click(dialog.getByRole("button", { name: "Send invitation" }));
    expect(await dialog.findByText("Choose at least one folder")).toBeVisible();
    await user.click(dialog.getByRole("checkbox", { name: "Launch" }));
    await user.click(dialog.getByRole("button", { name: "Send invitation" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/invite-member`).map((request) => request.body)).toEqual([
        { email: "sam@acme.test", role: "viewer", folderIds: "fld_launch", organizationId: TEST_ORG.id },
      ]);
    });
  });

  test("does not ask a plain member's browser for folder access", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    await renderInApp(<MembersPage currentUserId={MEMBER.userId} emailDelivery="smtp" />, { role: "member" });
    await screen.findByRole("row", { name: /Maya Member/ });

    expect(api.requestsTo("GET", "/api/v1/folder-access")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Folder access of/ })).not.toBeInTheDocument();
  });
});
