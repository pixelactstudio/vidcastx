// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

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

interface RetentionState {
  videoRetentionDays: number | null;
  legalHold: boolean;
  legalHoldSince: string | null;
}

const NO_HOLD: RetentionState = { videoRetentionDays: null, legalHold: false, legalHoldSince: null };

const RetentionPatch = z.object({
  videoRetentionDays: z.number().nullable().optional(),
  legalHold: z.boolean().optional(),
});

const MATCH = {
  id: "vid_falcon",
  title: "Falcon kickoff",
  status: "ready",
  createdAt: "2026-11-02T08:00:00.000Z",
  deletedAt: "2026-12-09T08:00:00.000Z",
  inMetadata: true,
  inTranscript: true,
  held: false,
};

/** A fake API for the Data page: exports, retention, holds and discovery. */
function fakeDataServer({
  retention = NO_HOLD,
  exports = [READY],
}: { retention?: RetentionState; exports?: unknown[] } = {}) {
  const state: { retention: RetentionState; held: { id: string; title: string }[] } = {
    retention: { ...retention },
    held: [],
  };
  return installFakeApi()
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
    })
    .on("GET", "/api/v1/organization/retention", () => reply(state.retention))
    .on("PATCH", "/api/v1/organization/retention", ({ body }) => {
      const patch = RetentionPatch.parse(body);
      state.retention = {
        ...state.retention,
        videoRetentionDays:
          patch.videoRetentionDays === undefined ? state.retention.videoRetentionDays : patch.videoRetentionDays,
        legalHold: patch.legalHold ?? state.retention.legalHold,
      };
      if (patch.legalHold === true) state.retention.legalHoldSince = "2026-12-10T08:00:00.000Z";
      return reply(state.retention);
    })
    .on("GET", "/api/v1/organization/legal-holds", () =>
      reply({
        data: state.held.map((video) => ({
          ...video,
          status: "ready",
          deletedAt: null,
          legalHoldSince: "2026-12-10T08:00:00.000Z",
          heldBy: "Maya Chen",
          reason: "Case 2026-114",
          thumbnailUrl: null,
        })),
      }),
    )
    .on("GET", "/api/v1/organization/discovery", () =>
      reply({ data: [{ ...MATCH, held: state.held.length > 0 }], more: false }),
    )
    .on("POST", "/api/v1/organization/legal-holds", () => {
      state.held = [{ id: MATCH.id, title: MATCH.title }];
      return reply({ changed: 1 });
    })
    .on("POST", "/api/v1/organization/legal-holds/release", () => {
      state.held = [];
      return reply({ changed: 1 });
    });
}

describe("Data page (DATA-08, MKT-18)", () => {
  test("lists the exports and starts a new one", async () => {
    const api = fakeDataServer();
    const { user } = await renderInApp(<DataSettingsPage />);

    const list = within(await screen.findByRole("list", { name: "Exports" }));
    expect(list.getByText("Whole organization")).toBeVisible();
    expect(list.getByText("2.0 KB · 3 videos · until Dec 8, 2026")).toBeVisible();
    expect(list.getByRole("button", { name: "Download" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Request export" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/organization/exports")).toHaveLength(1);
    });
    expect(await screen.findByText("Queued")).toBeVisible();
    // One export at a time: the button waits for the queued one.
    expect(screen.getByRole("button", { name: "Request export" })).toBeDisabled();
  });

  test("saves a video retention", async () => {
    const api = fakeDataServer();
    const { user } = await renderInApp(<DataSettingsPage />);

    await user.type(await screen.findByLabelText("Keep videos for (days)"), "365");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/organization/retention").map((request) => request.body)).toEqual([
        { videoRetentionDays: 365 },
      ]);
    });
  });

  test("an admin puts the organization on hold but cannot lift it", async () => {
    const api = fakeDataServer();
    const { user } = await renderInApp(<DataSettingsPage />, { role: "admin" });

    const hold = await screen.findByRole("switch", { name: "Hold everything in this organization" });
    await user.click(hold);

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/organization/retention").map((request) => request.body)).toEqual([
        { legalHold: true },
      ]);
    });
    expect(await screen.findByText("On since Dec 10, 2026. Only an owner can lift it.")).toBeVisible();
    expect(screen.getByRole("switch", { name: "Hold everything in this organization" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  test("finds a video, holds it, and lets the owner lift the hold", async () => {
    const api = fakeDataServer();
    const { user } = await renderInApp(<DataSettingsPage />);

    expect(await screen.findByText("No video is on hold.")).toBeVisible();
    await user.type(screen.getByLabelText("Words or names"), "falcon");
    await user.click(screen.getByRole("button", { name: "Find videos" }));

    const matches = within(await screen.findByRole("list", { name: "Matches" }));
    expect(matches.getByText("Falcon kickoff")).toBeVisible();
    expect(matches.getByText("In the trash")).toBeVisible();
    await user.click(matches.getByRole("button", { name: "Hold Falcon kickoff" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Place a legal hold" }));
    await user.type(dialog.getByLabelText("Reason"), "Case 2026-114");
    await user.click(dialog.getByRole("button", { name: "Place hold" }));

    const held = within(await screen.findByRole("list", { name: "Videos on hold" }));
    expect(api.requestsTo("POST", "/api/v1/organization/legal-holds").map((request) => request.body)).toEqual([
      { videoIds: ["vid_falcon"], reason: "Case 2026-114" },
    ]);
    expect(held.getByText("Held by Maya Chen · Dec 10, 2026 · “Case 2026-114”")).toBeVisible();
    await user.click(held.getByRole("button", { name: "Lift the hold on Falcon kickoff" }));
    expect(await screen.findByText("No video is on hold.")).toBeVisible();
  });

  test("is for owners and admins only", async () => {
    installFakeApi();
    await renderInApp(<DataSettingsPage />, { role: "member" });
    expect(screen.getByText("Owners and admins only")).toBeVisible();
  });
});
