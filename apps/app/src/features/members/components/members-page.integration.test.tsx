import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

// @vitest-environment jsdom
import type { MembersSearch } from "#app/features/members/validator/member-schema";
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

const FOLDERS = [
  { id: "fld_brand", name: "Brand", parentId: null },
  { id: "fld_launch", name: "Launch", parentId: "fld_brand" },
];

/** A person as the paged list answers: members and viewers can be limited to folders. */
function listRow({ id, userId, name, email, role }: MemberFixture) {
  return {
    id,
    userId,
    name,
    email,
    image: null,
    role,
    joinedAt: "2026-11-20T08:00:00.000Z",
    twoFactorEnabled: role === "owner",
    folderRestricted: false,
    folders: [],
  };
}

/** A fake API whose member and invitation lists change as the page edits them. */
function fakeOrganizationServer(initialMembers: MemberFixture[], initialInvitations: InvitationFixture[] = []) {
  // Copies: a role change must not leak into the shared fixtures and the tests after it.
  const members = initialMembers.map((member) => ({ ...member }));
  const invitations = [...initialInvitations];
  const api = installFakeApi()
    .on("GET", "/api/v1/organization/members", ({ query }) => {
      const q = query.get("q")?.toLowerCase() ?? "";
      const matches = members.filter((member) => `${member.name} ${member.email}`.toLowerCase().includes(q));
      const page = Number(query.get("page") ?? "1");
      const limit = Number(query.get("limit") ?? "20");
      return reply({
        members: matches.slice((page - 1) * limit, page * limit).map((member) => listRow(member)),
        total: matches.length,
        organizationTotal: members.length,
        page,
        limit,
      });
    })
    .on("GET", "/api/v1/folder-access", () => reply({ members: [], folders: FOLDERS }))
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

/** The page with the search the route would keep in the address. */
function Members({ userId, emailDelivery }: { userId: string; emailDelivery: "smtp" | "log" }) {
  const [search, setSearch] = useState<MembersSearch>({});
  return (
    <MembersPage currentUserId={userId} emailDelivery={emailDelivery} search={search} onSearchChange={setSearch} />
  );
}

async function renderMembers(
  me: MemberFixture,
  role: "owner" | "admin" | "member" = "owner",
  emailDelivery: "smtp" | "log" = "smtp",
) {
  return renderInApp(<Members userId={me.userId} emailDelivery={emailDelivery} />, { role });
}

/** A row of the members table; the phone list beside it names the same people. */
async function memberRowOf(name: RegExp) {
  const table = await screen.findByRole("table", { name: "Members" });
  return within(await within(table).findByRole("row", { name }));
}

async function openInvite(user: Awaited<ReturnType<typeof renderMembers>>["user"]) {
  await user.click(screen.getByRole("button", { name: "Invite people" }));
  return within(await screen.findByRole("dialog", { name: "Invite people" }));
}

async function invitationsTable(user: Awaited<ReturnType<typeof renderMembers>>["user"]) {
  await user.click(await screen.findByRole("tab", { name: /Invitations/ }));
  return within(await screen.findByRole("table", { name: "Invitations" }));
}

describe("Members page", () => {
  test("lists members with their roles and marks the signed-in user", async () => {
    fakeOrganizationServer([OWNER, ADMIN, MEMBER]);
    await renderMembers(ADMIN, "admin");

    const own = await memberRowOf(/Adam Admin/);
    expect(own.getByText(/\(you\)/)).toBeVisible();
    expect(own.getByText("adam@acme.test")).toBeVisible();
    expect((await memberRowOf(/Olivia Owner/)).getByText("Owner")).toBeVisible();
    expect((await memberRowOf(/Maya Member/)).getByText("Everything")).toBeVisible();
    expect(screen.getByRole("tab", { name: /Members\s*3/ })).toBeVisible();
  });

  test("lets an admin manage members but not owners or themselves", async () => {
    fakeOrganizationServer([OWNER, ADMIN, MEMBER]);
    await renderMembers(ADMIN, "admin");

    expect((await memberRowOf(/Maya Member/)).getByRole("button", { name: "Actions for Maya Member" })).toBeVisible();
    expect((await memberRowOf(/Olivia Owner/)).queryByRole("button")).not.toBeInTheDocument();
    expect((await memberRowOf(/Adam Admin/)).queryByRole("button")).not.toBeInTheDocument();
  });

  test("shows a plain member the list without any controls", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    await renderMembers(MEMBER, "member");

    await memberRowOf(/Olivia Owner/);
    expect(screen.queryByRole("button", { name: "Invite people" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(api.requestsTo("GET", `${AUTH}/list-invitations`)).toHaveLength(0);
    expect(api.requestsTo("GET", "/api/v1/folder-access")).toHaveLength(0);
  });

  test("changes a member's role, offering only the roles up to one's own", async () => {
    const api = fakeOrganizationServer([OWNER, ADMIN, MEMBER]);
    const { user } = await renderMembers(ADMIN, "admin");

    await user.click((await memberRowOf(/Maya Member/)).getByRole("button", { name: "Role of Maya Member: Member" }));
    expect((await screen.findAllByRole("menuitemradio")).map((item) => item.textContent)).toEqual([
      "ViewerWatches videos and live streams. Changes nothing.",
      "MemberUploads and edits videos, organizes folders.",
      "AdminAlso deletes videos and manages people, keys and settings.",
    ]);
    await user.click(screen.getByRole("menuitemradio", { name: /^Admin/ }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/update-member-role`).map((request) => request.body)).toEqual([
        { memberId: MEMBER.id, role: "admin", organizationId: TEST_ORG.id },
      ]);
    });
  });

  test("searches by name and says when nobody has it", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    const { user } = await renderMembers(OWNER);
    await memberRowOf(/Maya Member/);

    await user.type(screen.getByRole("searchbox", { name: "Search by name or email" }), "nobody");

    expect(await screen.findByText("Nobody has that name or email")).toBeVisible();
    expect(api.requestsTo("GET", "/api/v1/organization/members").at(-1)?.query.get("q")).toBe("nobody");
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(await screen.findByRole("table", { name: "Members" })).toBeVisible();
  });

  test("says how many of all people a search shows", async () => {
    fakeOrganizationServer([OWNER, MEMBER]);
    const { user } = await renderMembers(OWNER);
    await memberRowOf(/Maya Member/);

    await user.type(screen.getByRole("searchbox", { name: "Search by name or email" }), "maya");

    expect(await screen.findByText("1 of 2 people")).toBeVisible();
  });

  test("removes a member after confirmation", async () => {
    const api = fakeOrganizationServer([OWNER, MEMBER]);
    const { user } = await renderMembers(OWNER);

    await user.click((await memberRowOf(/Maya Member/)).getByRole("button", { name: "Actions for Maya Member" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove from organization" }));
    const confirm = within(await screen.findByRole("alertdialog", { name: "Remove Maya Member?" }));
    expect(confirm.getByText(/Maya loses access to the videos of Acme/)).toBeVisible();
    await user.click(confirm.getByRole("button", { name: "Remove from organization" }));

    await waitFor(() => {
      expect(screen.queryByText("maya@acme.test")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${AUTH}/remove-member`).map((request) => request.body)).toEqual([
      { memberIdOrEmail: MEMBER.id, organizationId: TEST_ORG.id },
    ]);
  });

  test("goes back a page when the last person on it is removed", async () => {
    const crowd = Array.from({ length: 19 }, (_, index) => ({
      ...MEMBER,
      id: `mem_${String(index)}`,
      userId: `usr_${String(index)}`,
      name: `Person ${String(index)}`,
      email: `person${String(index)}@acme.test`,
    }));
    fakeOrganizationServer([OWNER, ...crowd, MEMBER]);
    const { user } = await renderMembers(OWNER);
    await memberRowOf(/Olivia Owner/);
    await user.click(screen.getByRole("button", { name: "Next" }));

    await user.click((await memberRowOf(/Maya Member/)).getByRole("button", { name: "Actions for Maya Member" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove from organization" }));
    const confirm = within(await screen.findByRole("alertdialog", { name: "Remove Maya Member?" }));
    await user.click(confirm.getByRole("button", { name: "Remove from organization" }));

    expect(await memberRowOf(/Olivia Owner/)).toBeDefined();
    expect(screen.queryByText("maya@acme.test")).not.toBeInTheDocument();
  });

  test("invites someone by email with a role and shows the link", async () => {
    const api = fakeOrganizationServer([OWNER]);
    const { user } = await renderMembers(OWNER);
    await memberRowOf(/Olivia Owner/);

    const dialog = await openInvite(user);
    await user.type(dialog.getByLabelText("Email"), "  new.hire@acme.test ");
    await user.click(dialog.getByRole("radio", { name: /^Admin/ }));
    await user.click(dialog.getByRole("button", { name: "Send invitation" }));

    expect(await screen.findByText(/We sent new\.hire@acme\.test a link/)).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Link" })).toHaveValue(
      "http://localhost:4000/accept-invitation/inv_new",
    );
    await user.click(screen.getByRole("button", { name: "Invite someone else" }));
    expect(screen.getByLabelText("Email")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(api.requestsTo("POST", `${AUTH}/invite-member`).map((request) => request.body)).toEqual([
      { email: "new.hire@acme.test", role: "admin", organizationId: TEST_ORG.id },
    ]);
    const table = await invitationsTable(user);
    expect(within(table.getByRole("row", { name: /new\.hire@acme\.test/ })).getByText("Admin")).toBeVisible();
  });

  test("rejects an invitation without a valid email before asking the API", async () => {
    const api = fakeOrganizationServer([OWNER]);
    const { user } = await renderMembers(OWNER);
    await memberRowOf(/Olivia Owner/);

    const dialog = await openInvite(user);
    await user.click(dialog.getByRole("button", { name: "Send invitation" }));
    expect(await dialog.findByText("Enter an email address.")).toBeVisible();

    await user.type(dialog.getByLabelText("Email"), "not-an-email");
    await user.click(dialog.getByRole("button", { name: "Send invitation" }));
    expect(await dialog.findByText("Enter a valid email address.")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/invite-member`)).toHaveLength(0);
  });

  test("cancels a pending invitation", async () => {
    const api = fakeOrganizationServer([OWNER], [{ id: "inv_1", email: "pending@acme.test", role: "member" }]);
    const { user } = await renderMembers(OWNER);

    const table = await invitationsTable(user);
    await user.click(table.getByRole("button", { name: "Actions for pending@acme.test" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cancel invitation" }));

    expect(await screen.findByText("No open invitations")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/cancel-invitation`).map((request) => request.body)).toEqual([
      { invitationId: "inv_1" },
    ]);
  });

  test("without email on the server, says so and gives the link to send by hand", async () => {
    fakeOrganizationServer([OWNER], [{ id: "inv_1", email: "pending@acme.test", role: "member" }]);
    const { user } = await renderMembers(OWNER, "owner", "log");

    await invitationsTable(user);
    expect(screen.getByText("This server does not send email")).toBeVisible();

    const dialog = await openInvite(user);
    await user.type(dialog.getByLabelText("Email"), "new.hire@acme.test");
    await user.click(dialog.getByRole("button", { name: "Send invitation" }));

    expect(await screen.findByText(/send it to new\.hire@acme\.test yourself/)).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Link" })).toHaveValue(
      "http://localhost:4000/accept-invitation/inv_new",
    );
  });

  test("sends a pending invitation again", async () => {
    const api = fakeOrganizationServer([OWNER], [{ id: "inv_1", email: "pending@acme.test", role: "admin" }]);
    const { user } = await renderMembers(OWNER);

    const table = await invitationsTable(user);
    expect(table.getByRole("button", { name: "Copy link" })).toBeVisible();
    await user.click(table.getByRole("button", { name: "Actions for pending@acme.test" }));
    await user.click(await screen.findByRole("menuitem", { name: "Send again" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/invite-member`).map((request) => request.body)).toEqual([
        { email: "pending@acme.test", role: "admin", organizationId: TEST_ORG.id, resend: true },
      ]);
    });
  });

  test("labels an expired invitation and invites the same address again", async () => {
    const api = fakeOrganizationServer(
      [OWNER],
      [{ id: "inv_old", email: "late@acme.test", role: "member", expiresAt: "2020-01-01T00:00:00.000Z" }],
    );
    const { user } = await renderMembers(OWNER);

    const table = await invitationsTable(user);
    const row = within(table.getByRole("row", { name: /late@acme\.test/ }));
    expect(row.getByText("Expired")).toBeVisible();
    expect(row.queryByRole("button", { name: "Copy link" })).not.toBeInTheDocument();
    await user.click(row.getByRole("button", { name: "Invite again" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/invite-member`).map((request) => request.body)).toEqual([
        { email: "late@acme.test", role: "member", organizationId: TEST_ORG.id, resend: true },
      ]);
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
    const { user } = await renderMembers(OWNER);

    await user.click((await memberRowOf(/Maya Member/)).getByRole("button", { name: "Actions for Maya Member" }));
    await user.click(await screen.findByRole("menuitem", { name: "Folder access" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Folder access of Maya Member" }));
    await user.click(dialog.getByRole("radio", { name: /Only some folders/ }));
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
    const { user } = await renderMembers(OWNER);
    await memberRowOf(/Olivia Owner/);

    const dialog = await openInvite(user);
    await user.type(dialog.getByLabelText("Email"), "sam@acme.test");
    await user.click(dialog.getByRole("radio", { name: /^Viewer/ }));
    await user.click(dialog.getByRole("switch", { name: "Limit to chosen folders" }));
    await user.click(dialog.getByRole("button", { name: "Send invitation" }));
    expect(await dialog.findByText("Choose at least one folder.")).toBeVisible();
    await user.click(dialog.getByRole("checkbox", { name: "Launch" }));
    await user.click(dialog.getByRole("button", { name: "Send invitation" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/invite-member`).map((request) => request.body)).toEqual([
        { email: "sam@acme.test", role: "viewer", folderIds: "fld_launch", organizationId: TEST_ORG.id },
      ]);
    });
  });
});
