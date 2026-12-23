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
  resolvedByName: null,
  resolvedAt: null,
  createdAt: "2026-12-10T00:00:00.000Z",
  video: {
    id: "vid_film",
    title: "Short film",
    playbackId: "pb_film",
    visibility: "public",
    takenDown: false,
    thumbnailUrl: null,
    duration: 58,
    views: 1489,
  },
};

const listed = (report: object) => reply({ open: 1, reports: [report], total: 1, more: false });

function fakeReports(report: object = REPORT) {
  return installFakeApi()
    .on("GET", REPORTS, listed(report))
    .on("GET", `${REPORTS}/:id`, reply({ ...report, otherReports: 2 }))
    .on("PATCH", `${REPORTS}/rpt_1`, reply({ ...report, status: "actioned" }));
}

async function table() {
  return within(await screen.findByRole("table", { name: "Reports" }));
}

const decisions = (api: ReturnType<typeof installFakeApi>) =>
  api.requestsTo("PATCH", `${REPORTS}/rpt_1`).map((request) => request.body);

describe("Reports page", () => {
  test("lists open reports and dismisses one from its menu", async () => {
    const api = fakeReports();
    const { user } = await renderInApp(<ReportsPage />, { role: "admin", paths: PATHS });

    const rows = await table();
    expect(rows.getByText("Copyright infringement")).toBeInTheDocument();
    expect(rows.getByText("From owner@example.test")).toBeInTheDocument();
    expect(screen.getByText("1 open")).toBeInTheDocument();
    expect(api.requestsTo("GET", REPORTS)[0]?.query.get("status")).toBe("open");

    await user.click(rows.getByRole("button", { name: "Actions for the report on Short film" }));
    await user.click(await screen.findByRole("menuitem", { name: "Dismiss" }));

    await waitFor(() => {
      expect(decisions(api)).toEqual([{ status: "dismissed" }]);
    });
  });

  test("shows one report in full and keeps the note with the decision", async () => {
    const api = fakeReports();
    const { user } = await renderInApp(<ReportsPage />, { role: "owner", paths: PATHS });

    await user.click((await table()).getByRole("button", { name: "Short film" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Copyright infringement" }));
    expect(await dialog.findByText("2 other reports on this video.")).toBeInTheDocument();
    expect(dialog.getByRole("link", { name: "Open the video" })).toHaveAttribute("href", "/videos/vid_film");

    await user.type(dialog.getByRole("textbox", { name: "Note (optional)" }), "Licence checked");
    await user.click(dialog.getByRole("button", { name: "Mark as actioned" }));

    await waitFor(() => {
      expect(decisions(api)).toEqual([{ status: "actioned", resolution: "Licence checked" }]);
    });
  });

  test("takes the video down after confirming", async () => {
    const api = fakeReports();
    const { user } = await renderInApp(<ReportsPage />, { role: "owner", paths: PATHS });

    await user.click((await table()).getByRole("button", { name: "Actions for the report on Short film" }));
    await user.click(await screen.findByRole("menuitem", { name: "Take the video down" }));
    const confirm = within(await screen.findByRole("alertdialog", { name: "Take “Short film” down?" }));
    await user.click(confirm.getByRole("button", { name: "Take down" }));

    await waitFor(() => {
      expect(decisions(api)).toEqual([{ status: "actioned", takeDown: true, resolution: "Copyright infringement" }]);
    });
  });

  test("shows the note of a decided report and reopens it", async () => {
    const decided = {
      ...REPORT,
      status: "dismissed",
      resolution: "Our own footage",
      resolvedByName: "Tomas",
    };
    const api = fakeReports(decided);
    const { user } = await renderInApp(<ReportsPage />, { role: "owner", paths: PATHS });

    await user.click((await table()).getByRole("button", { name: "Short film" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Our own footage")).toBeInTheDocument();
    expect(dialog.getByText("Dismissed by Tomas")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Reopen" }));

    await waitFor(() => {
      expect(decisions(api)).toEqual([{ status: "open" }]);
    });
  });

  test("is for owners and admins only", async () => {
    installFakeApi();
    await renderInApp(<ReportsPage />, { role: "member" });
    expect(screen.getByText("Owners and admins only")).toBeInTheDocument();
  });
});
