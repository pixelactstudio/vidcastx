// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ReportsPage } from "#app/features/abuse-reports/components/reports-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const REPORTS = "/api/v1/reports";
const PATHS = ["/videos/$videoId"];

const REPORT = {
  id: "rpt_1",
  reason: "copyright",
  details: "This is my film",
  reporterEmail: "owner@example.test",
  status: "open",
  resolution: null,
  resolvedBy: null,
  resolvedAt: null,
  createdAt: "2026-12-10T00:00:00.000Z",
  video: { id: "vid_film", title: "Short film", playbackId: "pb_film", visibility: "public", takenDown: false },
};

describe("Reports page", () => {
  test("lists open reports and dismisses one", async () => {
    const api = installFakeApi()
      .on("GET", REPORTS, reply({ open: 1, reports: [REPORT] }))
      .on("PATCH", `${REPORTS}/rpt_1`, reply({ ...REPORT, status: "dismissed" }));
    const { user } = await renderInApp(<ReportsPage />, { role: "admin", paths: PATHS });

    const row = within(await screen.findByRole("row", { name: /Short film/ }));
    expect(row.getByText("Copyright infringement")).toBeInTheDocument();
    expect(row.getByText("From owner@example.test")).toBeInTheDocument();
    expect(api.requestsTo("GET", REPORTS)[0]?.query.get("status")).toBe("open");

    await user.click(row.getByRole("button", { name: "Actions for the report on Short film" }));
    await user.click(await screen.findByRole("menuitem", { name: "Dismiss" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", `${REPORTS}/rpt_1`).map((request) => request.body)).toEqual([
        { status: "dismissed" },
      ]);
    });
  });

  test("takes the video down after confirming", async () => {
    const api = installFakeApi()
      .on("GET", REPORTS, reply({ open: 1, reports: [REPORT] }))
      .on("PATCH", `${REPORTS}/rpt_1`, reply({ ...REPORT, status: "actioned" }));
    const { user } = await renderInApp(<ReportsPage />, { role: "owner", paths: PATHS });

    const row = within(await screen.findByRole("row", { name: /Short film/ }));
    await user.click(row.getByRole("button", { name: "Actions for the report on Short film" }));
    await user.click(await screen.findByRole("menuitem", { name: "Take the video down" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Take down" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", `${REPORTS}/rpt_1`).map((request) => request.body)).toEqual([
        { status: "actioned", takeDown: true, resolution: "Copyright infringement" },
      ]);
    });
  });

  test("is for owners and admins only", async () => {
    installFakeApi();
    await renderInApp(<ReportsPage />, { role: "member" });
    expect(screen.getByText("Owners and admins only")).toBeInTheDocument();
  });
});
