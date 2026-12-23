// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { SubOrganizationsPage } from "#app/features/organizations/components/sub-organizations-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const CHILDREN = "/api/v1/organization/children";

const europe = {
  id: "org_europe",
  name: "Acme Europe",
  slug: "acme-europe",
  logo: null,
  suspended: false,
  memberCount: 3,
  videoCount: 12,
  storageBytes: 2048,
  createdAt: "2026-12-09T10:00:00.000Z",
};

describe("Child organizations page", () => {
  test("lists the children and creates one with a slug made from its name", async () => {
    const api = installFakeApi()
      .on("GET", CHILDREN, reply({ organizations: [europe] }))
      .on("POST", CHILDREN, ({ body }) => {
        const input = z.object({ name: z.string(), slug: z.string() }).parse(body);
        return reply({ ...europe, id: "org_asia", ...input, memberCount: 1, videoCount: 0 });
      });
    const { user } = await renderInApp(<SubOrganizationsPage />, { role: "owner" });

    const row = within(await screen.findByRole("row", { name: /Acme Europe/ }));
    expect(row.getByText("12")).toBeVisible();
    expect(row.getByText("2.0 KB")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New organization" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Name"), "Acme Asia");
    await user.click(dialog.getByRole("button", { name: "Create organization" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", CHILDREN)).toHaveLength(1);
    });
    const body = z.object({ name: z.string(), slug: z.string() }).parse(api.requestsTo("POST", CHILDREN)[0]?.body);
    expect(body.name).toBe("Acme Asia");
    expect(body.slug).toMatch(/^acme-asia-[a-z0-9]{4}$/);
  });

  test("opens its own parent, also when another organization has the same name", async () => {
    const api = installFakeApi().on("PUT", "/api/v1/me/active-organization", reply({ organizationId: "org_parent" }));
    const namesake = { name: "Northwind", slug: "northwind", role: "owner" as const, viaParent: false, parent: null };
    const { user } = await renderInApp(<SubOrganizationsPage />, {
      role: "admin",
      paths: ["/home"],
      parent: { id: "org_parent", name: "Northwind" },
      others: [
        { ...namesake, id: "org_other", suspended: false },
        { ...namesake, id: "org_parent", suspended: false },
      ],
    });

    await user.click(screen.getByRole("button", { name: "Open Northwind" }));

    await waitFor(() => {
      expect(api.requestsTo("PUT", "/api/v1/me/active-organization").map((request) => request.body)).toEqual([
        { organizationId: "org_parent" },
      ]);
    });
  });

  test("opens a child organization and goes to its home", async () => {
    const api = installFakeApi()
      .on("GET", CHILDREN, reply({ organizations: [europe] }))
      .on("PUT", "/api/v1/me/active-organization", reply({ organizationId: europe.id }));
    const { user, router } = await renderInApp(<SubOrganizationsPage />, { role: "admin", paths: ["/home"] });

    await user.click(
      within(await screen.findByRole("row", { name: /Acme Europe/ })).getByRole("button", { name: "Open" }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/home");
    });
    expect(api.requestsTo("PUT", "/api/v1/me/active-organization").map((request) => request.body)).toEqual([
      { organizationId: europe.id },
    ]);
  });

  test("says what is lost before it deletes a child", async () => {
    const api = installFakeApi()
      .on("GET", CHILDREN, reply({ organizations: [europe] }))
      .on("DELETE", `${CHILDREN}/${europe.id}`, reply({ success: true }));
    const { user } = await renderInApp(<SubOrganizationsPage />, { role: "owner" });

    const row = within(await screen.findByRole("row", { name: /Acme Europe/ }));
    await user.click(row.getByRole("button", { name: "Actions for Acme Europe" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete organization" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete Acme Europe?" }));
    expect(dialog.getByText(/Its 3 members lose access at once and its 12 videos stop playing\./)).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Delete organization" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", `${CHILDREN}/${europe.id}`)).toHaveLength(1);
    });
  });

  test("tells a member it is for owners and admins, without asking the API", async () => {
    const api = installFakeApi();
    await renderInApp(<SubOrganizationsPage />, { role: "member" });

    expect(screen.getByText("Owners and admins only")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });
});
