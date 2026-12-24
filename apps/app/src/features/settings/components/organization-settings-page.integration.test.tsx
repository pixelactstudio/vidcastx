// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { OrganizationSettingsPage } from "#app/features/settings/components/organization-settings-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp, TEST_ORG } from "#app/test/render";

const AUTH = "/api/auth/organization";
const SETTINGS = "/api/v1/organization/settings";
const DOMAINS = "/api/v1/organization/domains";

const settings = {
  defaultVisibility: "private",
  defaultFolderId: null,
  aiEnabled: true,
  aiCaptions: true,
  aiChapters: true,
  aiSummary: true,
  aiTranslation: true,
  captionLanguages: null,
  trashRetentionDays: null,
  playbackTokenTtlSeconds: null,
  liveLatency: "standard",
  liveDvrWindowSeconds: 0,
  liveRecordingEnabled: true,
  liveReconnectWindowSeconds: 60,
  liveRecordingVisibility: null,
  liveCaptionsEnabled: false,
  encodingPreset: null,
  requireTwoFactor: false,
  brandName: null,
  brandAccentColor: null,
  showViewCount: true,
  brandLogoUrl: null,
  updatedAt: "2026-12-10T00:00:00.000Z",
  instanceDefaults: {
    captionLanguages: [],
    trashRetentionDays: 30,
    playbackTokenTtlSeconds: 3600,
    liveDvrMaxSeconds: 0,
  },
};

const pendingDomain = {
  id: "dom_1",
  domain: "acme.test",
  verified: false,
  verifiedAt: null,
  autoJoinRole: "member",
  verificationRecord: { type: "TXT", name: "acme.test", value: "vidcastx-verification=abc123" },
  createdAt: "2026-12-10T00:00:00.000Z",
};

function fakeOrganizationServer() {
  return installFakeApi()
    .on("GET", "/api/auth/get-session", reply(null))
    .on("GET", SETTINGS, reply(settings))
    .on("PATCH", SETTINGS, ({ body }) =>
      reply(typeof body === "object" && body !== null ? { ...settings, ...body } : settings),
    )
    .on("GET", DOMAINS, reply({ domains: [] }))
    .on(
      "GET",
      "/api/v1/organization/members",
      reply({ members: [], total: 2, organizationTotal: 3, page: 1, limit: 25 }),
    )
    .on("GET", "/api/v1/videos", reply({ videos: [], total: 214, page: 1, limit: 1 }))
    .on(
      "GET",
      "/api/v1/organization/two-factor",
      reply({
        members: [
          { userId: "usr_owner", twoFactorEnabled: true },
          { userId: "usr_member", twoFactorEnabled: false },
        ],
      }),
    )
    .on("POST", `${AUTH}/update`, reply({ id: TEST_ORG.id, name: "Acme Studios", slug: "acme-studios" }))
    .on("POST", `${AUTH}/leave`, failure(400, "You cannot leave the organization as the only owner"));
}

describe("Organization settings page", () => {
  test("renames the organization and changes its slug", async () => {
    const api = fakeOrganizationServer();
    const { user } = await renderInApp(<OrganizationSettingsPage />, { role: "admin" });

    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Organization ID")).toHaveValue(TEST_ORG.id);

    const name = screen.getByLabelText("Organization name");
    await user.clear(name);
    await user.type(name, "Acme Studios");
    const slug = screen.getByLabelText("Slug");
    await user.clear(slug);
    await user.type(slug, "acme-studios");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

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
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Use lowercase letters, digits and dashes.")).toBeVisible();
    expect(screen.getByRole("region", { name: "Unsaved changes" })).toHaveTextContent(
      "Your changes are not saved. One field is not right yet.",
    );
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

  test("offers no way out to someone who is here through the parent", async () => {
    fakeOrganizationServer();
    await renderInApp(<OrganizationSettingsPage />, {
      role: "admin",
      parent: { id: "org_parent", name: "Acme Group" },
    });

    expect(screen.getByText("You are an admin, through Acme Group")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Leave organization" })).not.toBeInTheDocument();
  });

  test("keeps the only owner from leaving", async () => {
    fakeOrganizationServer().on(
      "GET",
      "/api/v1/organization/members",
      reply({ members: [], total: 1, organizationTotal: 3, page: 1, limit: 25 }),
    );
    await renderInApp(<OrganizationSettingsPage />, { role: "owner" });

    expect(await screen.findByText("The only owner cannot leave. Make another owner first.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Leave organization" })).toBeDisabled();
  });

  test("keeps the owner in the organization when the API refuses the leaving", async () => {
    const api = fakeOrganizationServer();
    const { user } = await renderInApp(<OrganizationSettingsPage />, { role: "owner" });

    await screen.findByText("If you leave, you need a new invitation to come back.");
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

    expect(await screen.findByText("214 videos, 3 members")).toBeVisible();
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

  test("turns on the two-factor requirement for an owner who has two-factor", async () => {
    const api = fakeOrganizationServer();
    const { user } = await renderInApp(<OrganizationSettingsPage twoFactorEnabled />, { role: "owner" });

    const toggle = await screen.findByRole("switch", { name: "Require it for every member" });
    expect(toggle).not.toHaveAttribute("aria-disabled", "true");
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([{ requireTwoFactor: true }]);
    });
  });

  test("keeps the requirement off until the admin has two-factor themselves", async () => {
    fakeOrganizationServer();
    await renderInApp(<OrganizationSettingsPage twoFactorEnabled={false} />, { role: "admin" });

    // Base UI renders the switch as a span, so it is disabled through aria-disabled.
    expect(await screen.findByRole("switch", { name: "Require it for every member" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByText("Turn it on for your own account first")).toBeVisible();
  });

  test("says who still has no two-factor once it is required", async () => {
    fakeOrganizationServer().on("GET", SETTINGS, reply({ ...settings, requireTwoFactor: true }));
    await renderInApp(<OrganizationSettingsPage twoFactorEnabled />, { role: "owner" });

    expect(await screen.findByText("1 of 2 members haven't set up two-factor sign-in yet.")).toBeVisible();
  });

  test("adds an email domain, shows its TXT record and verifies it", async () => {
    const api = fakeOrganizationServer()
      .on("POST", DOMAINS, reply(pendingDomain))
      .on("POST", `${DOMAINS}/:id/verify`, reply({ ...pendingDomain, verified: true }));
    const { user } = await renderInApp(<OrganizationSettingsPage />, { role: "admin" });

    await user.click(await screen.findByRole("button", { name: "Add domain" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add an email domain" }));
    await user.type(dialog.getByLabelText("Domain"), "Acme.test");
    await user.selectOptions(dialog.getByLabelText("Joins as"), "viewer");
    api.on("GET", DOMAINS, reply({ domains: [pendingDomain] }));
    await user.click(dialog.getByRole("button", { name: "Add domain" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", DOMAINS).map((request) => request.body)).toEqual([
        { domain: "acme.test", autoJoinRole: "viewer" },
      ]);
    });
    expect(await screen.findByLabelText("Value")).toHaveValue("vidcastx-verification=abc123");

    await user.click(screen.getByRole("button", { name: "Verify acme.test" }));
    await waitFor(() => {
      expect(api.requestsTo("POST", `${DOMAINS}/:id/verify`)).toHaveLength(1);
    });
  });

  test("refuses a domain that is not one before sending it", async () => {
    const api = fakeOrganizationServer();
    const { user } = await renderInApp(<OrganizationSettingsPage />, { role: "owner" });

    await user.click(await screen.findByRole("button", { name: "Add domain" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add an email domain" }));
    await user.type(dialog.getByLabelText("Domain"), "not a domain");
    await user.click(dialog.getByRole("button", { name: "Add domain" }));

    expect(await screen.findByText("Enter a domain such as example.com.")).toBeVisible();
    expect(api.requestsTo("POST", DOMAINS)).toHaveLength(0);
  });

  test("shows members neither the two-factor switch nor the domains", async () => {
    fakeOrganizationServer();
    await renderInApp(<OrganizationSettingsPage />, { role: "member" });

    expect(screen.queryByRole("switch", { name: "Require it for every member" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add domain" })).not.toBeInTheDocument();
  });
});
