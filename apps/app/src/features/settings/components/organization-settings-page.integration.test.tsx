// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { OrganizationSettingsPage } from "#app/features/settings/components/organization-settings-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp, TEST_ORG } from "#app/test/render";

const AUTH = "/api/auth/organization";

function fakeOrganizationServer() {
  return installFakeApi()
    .on("GET", "/api/auth/get-session", reply(null))
    .on("POST", `${AUTH}/update`, reply({ id: TEST_ORG.id, name: "Acme Studios", slug: "acme-studios" }))
    .on("POST", `${AUTH}/leave`, failure(400, "You cannot leave the organization as the only owner"));
}

describe("Organization settings page", () => {
  test("renames the organization and changes its slug", async () => {
    const api = fakeOrganizationServer();
    const { user } = await renderInApp(<OrganizationSettingsPage />, { role: "admin" });

    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    expect(screen.getByLabelText("Organization ID")).toHaveValue(TEST_ORG.id);

    const name = screen.getByLabelText("Organization name");
    await user.clear(name);
    await user.type(name, "Acme Studios");
    const slug = screen.getByLabelText("Slug");
    await user.clear(slug);
    await user.type(slug, "acme-studios");
    await user.click(save);

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/update`).map((request) => request.body)).toEqual([
        { organizationId: TEST_ORG.id, data: { name: "Acme Studios", slug: "acme-studios" } },
      ]);
    });
  });

  test("rejects a slug with capitals or spaces before sending it", async () => {
    const api = fakeOrganizationServer();
    const { user } = await renderInApp(<OrganizationSettingsPage />, { role: "owner" });

    const slug = screen.getByLabelText("Slug");
    await user.clear(slug);
    await user.type(slug, "Acme Studios");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Use lowercase letters, digits and dashes")).toBeVisible();
    expect(screen.getByLabelText("Slug")).toHaveAttribute("aria-invalid", "true");
    expect(api.requestsTo("POST", `${AUTH}/update`)).toHaveLength(0);
  });

  test("shows members the settings without a form", async () => {
    fakeOrganizationServer();
    await renderInApp(<OrganizationSettingsPage />, { role: "member" });

    expect(screen.getByText("Only owners and admins can change these.")).toBeVisible();
    expect(screen.queryByLabelText("Organization name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete organization" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leave organization" })).toBeVisible();
  });

  test("keeps the owner in the organization when the API refuses the last owner leaving", async () => {
    const api = fakeOrganizationServer();
    const { user } = await renderInApp(<OrganizationSettingsPage />, { role: "owner" });

    await user.click(screen.getByRole("button", { name: "Leave organization" }));
    const confirm = within(await screen.findByRole("alertdialog", { name: `Leave ${TEST_ORG.name}?` }));
    await user.click(confirm.getByRole("button", { name: "Leave organization" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/leave`).map((request) => request.body)).toEqual([
        { organizationId: TEST_ORG.id },
      ]);
    });
    expect(api.requestsTo("POST", `${AUTH}/set-active`)).toHaveLength(0);
  });

  test("asks the owner to type the organization's name before deleting it", async () => {
    fakeOrganizationServer();
    const { user } = await renderInApp(<OrganizationSettingsPage />, { role: "owner" });

    await user.click(screen.getByRole("button", { name: "Delete organization" }));
    const dialog = within(await screen.findByRole("dialog", { name: `Delete ${TEST_ORG.name}?` }));
    const confirm = dialog.getByRole("button", { name: "Delete organization" });
    expect(confirm).toBeDisabled();

    await user.type(dialog.getByLabelText(/to confirm/), "acme");
    expect(confirm).toBeDisabled();
    await user.clear(dialog.getByLabelText(/to confirm/));
    await user.type(dialog.getByLabelText(/to confirm/), TEST_ORG.name);
    expect(confirm).toBeEnabled();
  });
});
