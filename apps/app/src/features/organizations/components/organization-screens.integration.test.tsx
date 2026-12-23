// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { BlockedOrganizationScreen } from "#app/features/organizations/components/blocked-organization-screen";
import { CreateOrganizationScreen } from "#app/features/organizations/components/create-organization-screen";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const PATHS = ["/home", "/library", "/sign-in", "/create-organization", "/two-factor-setup"];

const SCHOOLS: OrganizationSummary = {
  id: "org_schools",
  name: "Acme Schools",
  slug: "acme-schools",
  role: "member",
  viaParent: false,
  parent: { id: "org_acme", name: "Acme" },
  suspended: false,
};

describe("Create or choose an organization", () => {
  test("says when this server does not let the person make one", async () => {
    installFakeApi().on(
      "POST",
      "/api/auth/organization/create",
      reply({ code: "YOU_ARE_NOT_ALLOWED_TO_CREATE_A_NEW_ORGANIZATION", message: "You are not allowed" }, 403),
    );
    const { user } = await renderInApp(
      <CreateOrganizationScreen organizations={[]} canGoBack={false} email="ada@example.test" />,
      { paths: PATHS },
    );

    expect(screen.getByRole("heading", { name: "Create your organization" })).toBeVisible();
    expect(screen.getByText("Signed in as ada@example.test")).toBeVisible();
    await user.type(screen.getByLabelText("Organization name"), "Northwind");
    await user.click(screen.getByRole("button", { name: "Create organization" }));

    expect(await screen.findByText("You cannot create an organization here")).toBeVisible();
  });

  test("opens one of the organizations the person has", async () => {
    const api = installFakeApi().on("PUT", "/api/v1/me/active-organization", reply({ organizationId: SCHOOLS.id }));
    const { user, router } = await renderInApp(
      <CreateOrganizationScreen organizations={[SCHOOLS]} canGoBack email="ada@example.test" />,
      { paths: PATHS },
    );

    expect(screen.getByRole("link", { name: "Back to the library" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Acme Schools/ }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/home");
    });
    expect(api.requestsTo("PUT", "/api/v1/me/active-organization").map((request) => request.body)).toEqual([
      { organizationId: SCHOOLS.id },
    ]);
  });
});

describe("Blocked organization", () => {
  test("sends a member without two-factor to set it up, or to another organization", async () => {
    await renderInApp(
      <BlockedOrganizationScreen reason="two_factor_required" organizationName="Acme" others={[SCHOOLS]} />,
      { paths: PATHS },
    );

    expect(screen.getByRole("heading", { name: "Two-factor sign-in is required" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Set up two-factor authentication" })).toHaveAttribute(
      "href",
      "/two-factor-setup",
    );
    expect(screen.getByRole("button", { name: /Acme Schools/ })).toBeVisible();
  });

  test("offers a new organization when a suspended one was the only one", async () => {
    await renderInApp(<BlockedOrganizationScreen reason="org_suspended" organizationName="Acme" others={[]} />, {
      paths: PATHS,
    });

    expect(screen.getByRole("heading", { name: "Organization suspended" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Create an organization" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("forgets what the person was shown when they sign out", async () => {
    installFakeApi().on("POST", "/api/auth/sign-out", reply({ success: true }));
    const { user, router, queryClient } = await renderInApp(
      <BlockedOrganizationScreen reason="org_suspended" organizationName="Acme" others={[]} />,
      { paths: PATHS },
    );
    queryClient.setQueryData(["org", "org_test", "library"], ["secret"]);

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/sign-in");
    });
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });
});
