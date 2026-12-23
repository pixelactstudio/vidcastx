// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { AdminPage } from "#app/features/admin/components/admin-page";
import { installFakeApi, reply } from "#app/test/fake-api";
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
    const { user } = await renderInApp(<AdminPage />, { paths: ["/home"], instanceAdmin: true });

    await user.click(await screen.findByRole("tab", { name: "Accounts" }));
    const row = within(await screen.findByRole("row", { name: /maya@acme\.test/ }));
    await user.click(row.getByRole("button", { name: "Actions for maya@acme.test" }));
    await user.click(await screen.findByRole("menuitem", { name: "Suspend" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Suspend maya@acme.test?" }));
    await user.click(dialog.getByRole("button", { name: "Suspend account" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${ADMIN}/users/:id/ban`).map((request) => request.path)).toEqual([
        `${ADMIN}/users/${maya.id}/ban`,
      ]);
    });
  });

  test("shows each organization's storage and verifies a domain for it", async () => {
    const api = fakeAdminServer();
    const { user } = await renderInApp(<AdminPage />, { paths: ["/home"], instanceAdmin: true });

    expect(await screen.findByText("6,412")).toBeVisible();
    const row = within(await screen.findByRole("row", { name: /Acme/ }));
    expect(row.getByText("5.0 GB")).toBeVisible();

    await user.click(row.getByRole("button", { name: "Actions for Acme" }));
    await user.click(await screen.findByRole("menuitem", { name: "Domains" }));
    await user.click(await screen.findByRole("button", { name: "Verify acme.test" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${ADMIN}/organizations/:id/domains/:domainId/verify`)).toHaveLength(1);
    });
  });
});
