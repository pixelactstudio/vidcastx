import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";

// @vitest-environment jsdom
import type { DataTab } from "#app/features/settings/constants/data-tabs";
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
  thumbnailUrl: null,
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
    .on("GET", "/api/v1/organization/settings", () =>
      reply({ trashRetentionDays: null, instanceDefaults: { trashRetentionDays: 30 } }),
    )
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

async function renderTab(tab: DataTab, role: "owner" | "admin" | "member" = "owner") {
  return renderInApp(<DataSettingsPage tab={tab} onTabChange={vi.fn()} />, { role });
}

describe("Data page (DATA-08, MKT-18)", () => {
  test("lists the exports and starts a new one", async () => {
    const api = fakeDataServer();
    const { user } = await renderTab("exports");

    const table = within(await screen.findByRole("table", { name: "Exports" }));
    expect(table.getByText("Whole organization")).toBeVisible();
    expect(table.getByText("2.0 KB")).toBeVisible();
    expect(table.getByRole("button", { name: "Download Whole organization" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Export everything" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/organization/exports")).toHaveLength(1);
    });
    expect((await screen.findAllByText("Queued")).length).toBeGreaterThan(0);
    // One export at a time: the button waits for the queued one.
    expect(screen.getByRole("button", { name: "Export everything" })).toBeDisabled();
  });

  test("offers the first export when there is none", async () => {
    fakeDataServer({ exports: [] });
    await renderTab("exports");

    expect(await screen.findByText("No exports yet")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Export everything" })).toHaveLength(1);
  });

  test("saves a video retention from the save bar", async () => {
    const api = fakeDataServer();
    const { user } = await renderTab("retention");

    await user.type(await screen.findByLabelText("Keep videos for"), "365");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/organization/retention").map((request) => request.body)).toEqual([
        { videoRetentionDays: 365 },
      ]);
    });
  });

  test("an admin puts the organization on hold but cannot lift it", async () => {
    const api = fakeDataServer();
    const { user } = await renderTab("retention", "admin");

    await user.click(await screen.findByRole("button", { name: "Place hold" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Hold everything in Acme?" }));
    await user.click(dialog.getByRole("button", { name: "Place hold" }));

    expect(await screen.findByText("Everything has been on hold since Dec 10, 2026")).toBeVisible();
    expect(screen.getByText(/keeps them for 30 more days/)).toBeVisible();
    expect(api.requestsTo("PATCH", "/api/v1/organization/retention").map((request) => request.body)).toEqual([
      { legalHold: true },
    ]);
    expect(screen.queryByRole("button", { name: "Lift hold" })).not.toBeInTheDocument();
  });

  test("finds a video and holds it with a reason", async () => {
    const api = fakeDataServer();
    const { user } = await renderTab("discovery");

    await user.type(screen.getByLabelText("Words to look for"), "falcon{Enter}");

    const matches = within(await screen.findByRole("table", { name: "Matches" }));
    expect(matches.getByText("Falcon kickoff")).toBeVisible();
    expect(matches.getByText("In the trash")).toBeVisible();
    await user.click(matches.getByRole("button", { name: "Hold Falcon kickoff" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Hold Falcon kickoff?" }));
    await user.type(dialog.getByLabelText("Reason"), "Case 2026-114");
    await user.click(dialog.getByRole("button", { name: "Place hold" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/organization/legal-holds").map((request) => request.body)).toEqual([
        { videoIds: ["vid_falcon"], reason: "Case 2026-114" },
      ]);
    });
    expect(await matches.findByText("On hold")).toBeVisible();
  });

  test("lets the owner lift the hold on one video", async () => {
    const api = fakeDataServer();
    api.on("GET", "/api/v1/organization/legal-holds", () =>
      reply({
        data: [
          {
            id: "vid_falcon",
            title: "Falcon kickoff",
            status: "ready",
            deletedAt: null,
            legalHoldSince: "2026-12-10T08:00:00.000Z",
            heldBy: "Maya Chen",
            reason: "Case 2026-114",
            thumbnailUrl: null,
          },
        ],
      }),
    );
    const { user } = await renderTab("retention");

    expect(await screen.findByText("On hold since Dec 10, 2026 · Maya Chen · “Case 2026-114”")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Lift the hold on Falcon kickoff" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Lift the hold on Falcon kickoff?" }));
    await user.click(dialog.getByRole("button", { name: "Lift hold" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/organization/legal-holds/release").map((request) => request.body)).toEqual(
        [{ videoIds: ["vid_falcon"] }],
      );
    });
  });

  test("is for owners and admins only", async () => {
    installFakeApi();
    await renderTab("exports", "member");
    expect(screen.getByText("Owners and admins only")).toBeVisible();
  });
});
