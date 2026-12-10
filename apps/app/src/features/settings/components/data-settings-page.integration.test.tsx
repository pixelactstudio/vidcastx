// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { DataSettingsPage } from "#app/features/settings/components/data-settings-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const READY = {
  id: "exp_ready",
  kind: "organization",
  query: null,
  status: "ready",
  byteSize: 2048,
  videoCount: 3,
  error: null,
  createdAt: "2026-12-01T08:00:00.000Z",
  completedAt: "2026-12-01T08:02:00.000Z",
  expiresAt: "2026-12-08T08:02:00.000Z",
};

describe("Data page (DATA-08)", () => {
  test("lists the exports and starts a new one", async () => {
    const exports: unknown[] = [READY];
    const api = installFakeApi()
      .on("GET", "/api/v1/organization/exports", () => reply({ data: exports }))
      .on("POST", "/api/v1/organization/exports", () => {
        const queued = {
          ...READY,
          id: "exp_new",
          status: "queued",
          byteSize: null,
          videoCount: null,
          completedAt: null,
          expiresAt: null,
        };
        exports.unshift(queued);
        return reply(queued, 202);
      });
    const { user } = await renderInApp(<DataSettingsPage />);

    const list = within(await screen.findByRole("list", { name: "Exports" }));
    expect(list.getByText("Whole organization")).toBeVisible();
    expect(list.getByText("2.0 KB · 3 videos · until Dec 8, 2026")).toBeVisible();
    expect(list.getByRole("button", { name: "Download" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Export everything" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/organization/exports")).toHaveLength(1);
    });
    expect(await screen.findByText("Queued")).toBeVisible();
    // One export at a time: the button waits for the queued one.
    expect(screen.getByRole("button", { name: "Export everything" })).toBeDisabled();
  });

  test("is for owners and admins only", async () => {
    installFakeApi();
    await renderInApp(<DataSettingsPage />, { role: "member" });
    expect(screen.getByText("Owners and admins only")).toBeVisible();
  });
});
