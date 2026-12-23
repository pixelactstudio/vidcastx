// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { AdminPage } from "#app/features/admin/components/admin-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const ADMIN = "/api/v1/admin";

const maya = {
  id: "usr_maya",
  name: "Maya Member",
  email: "maya@acme.test",
  emailVerified: true,
  twoFactorEnabled: false,
  instanceAdmin: false,
  banned: false,
  banReason: null,
  deletedAt: null,
  organizationCount: 2,
  createdAt: "2026-12-01T10:00:00.000Z",
};

const acme = {
  id: "org_acme",
  name: "Acme",
  slug: "acme",
  parent: null,
  suspended: false,
  suspendedReason: null,
  deletedAt: null,
  memberCount: 4,
  videoCount: 9,
  storageBytes: 5 * 1024 ** 3,
  createdAt: "2026-12-01T10:00:00.000Z",
};

const domain = {
  id: "dom_acme",
  domain: "acme.test",
  verified: false,
  verifiedAt: null,
  autoJoinRole: "member",
  verificationRecord: { type: "TXT", name: "acme.test", value: "vidcastx-verification=x" },
  createdAt: "2026-12-01T10:00:00.000Z",
};

function fakeAdminServer() {
  return installFakeApi()
    .on("GET", `${ADMIN}/stats`, reply({ accounts: 128, organizations: 23, videos: 6412, storageBytes: 0 }))
    .on("GET", `${ADMIN}/users`, reply({ users: [maya], total: 1 }))
    .on("GET", `${ADMIN}/organizations`, reply({ organizations: [acme], total: 1 }))
    .on("POST", `${ADMIN}/users/:id/ban`, reply({ status: "suspended", id: maya.id }))
    .on("POST", `${ADMIN}/organizations/:id/suspend`, reply({ status: "suspended", id: acme.id }))
    .on("GET", `${ADMIN}/organizations/:id/domains`, reply({ domains: [domain] }))
    .on("POST", `${ADMIN}/organizations/:id/domains/:domainId/verify`, reply({ ...domain, verified: true }));
}

describe("Instance administration page", () => {
  test("suspends an account after confirmation", async () => {
    const api = fakeAdminServer();
    const { user } = await renderInApp(<AdminPage section="accounts" />, { paths: ["/home"], instanceAdmin: true });

    const row = within(await screen.findByRole("row", { name: /maya@acme\.test/ }));
    await user.click(row.getByRole("button", { name: "Actions for Maya Member" }));
    await user.click(await screen.findByRole("menuitem", { name: "Suspend" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Suspend Maya Member?" }));
    await user.click(dialog.getByRole("button", { name: "Suspend account" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${ADMIN}/users/:id/ban`).map((request) => request.path)).toEqual([
        `${ADMIN}/users/${maya.id}/ban`,
      ]);
    });
  });

  test("shows each organization's storage and verifies a domain for it", async () => {
    const api = fakeAdminServer();
    const { user } = await renderInApp(<AdminPage section="organizations" />, {
      paths: ["/home"],
      instanceAdmin: true,
    });

    expect(await screen.findByText(/^6,412 videos/)).toBeVisible();
    expect(screen.getByText("1 organization")).toBeVisible();
    const row = within(await screen.findByRole("row", { name: /Acme/ }));
    expect(row.getByText("5.0 GB")).toBeVisible();

    await user.click(row.getByRole("button", { name: "Actions for Acme" }));
    await user.click(await screen.findByRole("menuitem", { name: "Email domains" }));
    await user.click(await screen.findByRole("button", { name: "Verify acme.test" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${ADMIN}/organizations/:id/domains/:domainId/verify`)).toHaveLength(1);
    });
  });

  test("says in the question why an account was not deleted", async () => {
    fakeAdminServer().on("DELETE", `${ADMIN}/users/:id`, reply({ error: "Acme needs another owner first." }, 409));
    const { user } = await renderInApp(<AdminPage section="accounts" />, { paths: ["/home"], instanceAdmin: true });

    const row = within(await screen.findByRole("row", { name: /maya@acme\.test/ }));
    await user.click(row.getByRole("button", { name: "Actions for Maya Member" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete account" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete the account of Maya Member?" }));
    await user.click(dialog.getByRole("button", { name: "Delete account" }));

    expect(await dialog.findByText("Acme needs another owner first.")).toBeVisible();
    expect(dialog.getByText("Not deleted")).toBeVisible();
  });

  test("steps back when the last account of the last page is deleted", async () => {
    let gone = false;
    const other = { ...maya, id: "usr_noor", name: "Noor Last", email: "noor@acme.test" };
    installFakeApi()
      .on("GET", `${ADMIN}/stats`, reply({ accounts: 51, organizations: 1, videos: 0, storageBytes: 0 }))
      .on("GET", `${ADMIN}/users`, ({ query }) => {
        const second = query.get("offset") === "50";
        const rows = second ? (gone ? [] : [other]) : [maya];
        return reply({ users: rows, total: gone ? 50 : 51 });
      })
      .on("DELETE", `${ADMIN}/users/:id`, () => {
        gone = true;
        return reply({ status: "deleted", id: other.id });
      });
    const { user } = await renderInApp(<AdminPage section="accounts" />, { paths: ["/home"], instanceAdmin: true });

    await user.click(await screen.findByRole("button", { name: "Next" }));
    const row = within(await screen.findByRole("row", { name: /noor@acme\.test/ }));
    await user.click(row.getByRole("button", { name: "Actions for Noor Last" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete account" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete the account of Noor Last?" }));
    await user.click(dialog.getByRole("button", { name: "Delete account" }));

    expect(await screen.findByRole("row", { name: /maya@acme\.test/ })).toBeVisible();
    expect(screen.getByText("50 accounts")).toBeVisible();
  });

  test("offers to clear a search that finds nothing", async () => {
    installFakeApi()
      .on("GET", `${ADMIN}/stats`, reply({ accounts: 1, organizations: 1, videos: 0, storageBytes: 0 }))
      .on("GET", `${ADMIN}/users`, ({ query }) =>
        reply(query.get("search") ? { users: [], total: 0 } : { users: [maya], total: 1 }),
      );
    const { user } = await renderInApp(<AdminPage section="accounts" />, { paths: ["/home"], instanceAdmin: true });

    await user.type(await screen.findByRole("searchbox", { name: "Search accounts" }), "zed");
    expect(await screen.findByText("No accounts match “zed”")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(await screen.findByRole("row", { name: /maya@acme\.test/ })).toBeVisible();
  });

  test("says what a failed list has not harmed", async () => {
    installFakeApi()
      .on("GET", `${ADMIN}/stats`, reply({ accounts: 1, organizations: 1, videos: 0, storageBytes: 0 }))
      .on("GET", `${ADMIN}/users`, failure(500, "The server did not answer."));
    await renderInApp(<AdminPage section="accounts" />, { paths: ["/home"], instanceAdmin: true });

    expect(await screen.findByText(/Nobody was signed out\./)).toBeVisible();
  });
});
