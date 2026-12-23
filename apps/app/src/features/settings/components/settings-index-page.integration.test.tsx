// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { SettingsIndexPage } from "#app/features/settings/components/settings-index-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const MEMBERS = "/api/auth/organization/list-members";

function member(userId: string) {
  return { userId, role: "member", user: { name: userId, email: `${userId}@acme.test` } };
}

describe("Settings list", () => {
  test("lists every page a member can open, with the number of people", async () => {
    const api = installFakeApi().on("GET", MEMBERS, reply({ members: [member("a"), member("b")], total: 2 }));
    await renderInApp(<SettingsIndexPage />, { role: "member" });

    expect(await screen.findByText("2 people")).toBeVisible();
    for (const name of ["Organization", "Defaults", "Members", "Data", "AI", "Account", "System"]) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole("link", { name: "Usage" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Audit log" })).toBeNull();
    expect(api.requests).toHaveLength(1);
  });
});
