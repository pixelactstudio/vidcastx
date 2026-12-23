// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { AuditLogPage } from "#app/features/audit-log/components/audit-log-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const EVENTS = "/api/v1/audit-events";
const MEMBERS = "/api/auth/organization/list-members";

/** The page asks for the members to filter by person. */
function fakeAuditServer() {
  return installFakeApi().on("GET", MEMBERS, reply({ members: [], total: 0 }));
}

function event(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    actorType: "user",
    actorLabel: "Olivia Owner <olivia@acme.test>",
    actorUserId: "usr_owner",
    actorApiKeyId: null,
    action: "member.role_changed",
    targetType: "member",
    targetId: "usr_member",
    targetLabel: "Maya Member",
    details: { from: "member", to: "admin" },
    ipAddress: "203.0.113.7",
    createdAt: "2026-12-10T09:00:00.000Z",
    ...overrides,
  };
}

describe("Audit log page", () => {
  test("lists events with who, what and on what, and loads older ones", async () => {
    const api = fakeAuditServer().on("GET", EVENTS, ({ query }) =>
      query.get("cursor") === "next"
        ? reply({ events: [event("aud_2", { action: "api_key.created", targetType: "api_key" })], nextCursor: null })
        : reply({ events: [event("aud_1")], nextCursor: "next" }),
    );
    const { user } = await renderInApp(<AuditLogPage />, { role: "admin" });

    const row = within(await screen.findByRole("row", { name: /Member role changed/ }));
    expect(row.getByText("Olivia Owner")).toBeVisible();
    expect(row.getByText(/203\.0\.113\.7/)).toBeVisible();
    expect(row.getByText("from: member · to: admin")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Load older events" }));
    expect(await screen.findByRole("row", { name: /Api key created/ })).toBeVisible();
    expect(api.requestsTo("GET", EVENTS).map((request) => request.query.get("cursor"))).toEqual([null, "next"]);
  });

  test("filters by what changed", async () => {
    const api = fakeAuditServer().on("GET", EVENTS, reply({ events: [], nextCursor: null }));
    const { user } = await renderInApp(<AuditLogPage />, { role: "owner" });

    expect(await screen.findByText("No events")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Show"), "Webhooks");

    await waitFor(() => {
      expect(api.requestsTo("GET", EVENTS).map((request) => request.query.get("targetType"))).toContain("webhook");
    });
  });

  test("exports the filtered events as CSV", async () => {
    const api = fakeAuditServer()
      .on("GET", EVENTS, reply({ events: [event("aud_1")], nextCursor: null }))
      .on("GET", `${EVENTS}/export`, reply("time,actor_type\r\n"));
    URL.createObjectURL = () => "blob:audit";
    URL.revokeObjectURL = () => undefined;
    const { user } = await renderInApp(<AuditLogPage />, { role: "admin" });

    await screen.findByRole("row", { name: /Member role changed/ });
    await user.click(screen.getByRole("button", { name: "Export CSV" }));

    await waitFor(() => {
      expect(api.requestsTo("GET", `${EVENTS}/export`)).toHaveLength(1);
    });
  });

  test("tells a member it is for owners and admins, without asking the API", async () => {
    const api = installFakeApi();
    await renderInApp(<AuditLogPage />, { role: "member" });

    expect(screen.getByText("Owners and admins only")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });
});
