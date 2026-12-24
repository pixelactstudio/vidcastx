// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { usageRange } from "#app/features/analytics/api/usage";
import { UsagePage } from "#app/features/analytics/components/usage-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const USAGE = "/api/v1/organization/usage";

const REPORT = {
  from: "2026-12-01",
  to: "2026-12-03",
  storage: { bytes: 5 * 1024 ** 3, measuredOn: "2026-12-03" },
  quotas: {
    storageBytes: null,
    encodedMinutesPerMonth: null,
    encodedSecondsThisMonth: 2 * 3600,
    liveHoursPerMonth: null,
    liveSecondsThisMonth: 0,
  },
  totals: {
    encodedSeconds: 2 * 3600,
    deliveredSeconds: 45 * 60,
    views: 1234,
    storageByteDays: 12_500_000_000,
    peakStorageBytes: 5 * 1024 ** 3,
  },
  daily: [
    { day: "2026-12-01", storageBytes: null, encodedSeconds: 0, deliveredSeconds: 0, views: 0 },
    { day: "2026-12-02", storageBytes: 4 * 1024 ** 3, encodedSeconds: 3600, deliveredSeconds: 600, views: 34 },
    { day: "2026-12-03", storageBytes: 5 * 1024 ** 3, encodedSeconds: 3600, deliveredSeconds: 2100, views: 1200 },
  ],
};

describe("usageRange", () => {
  const now = new Date("2026-03-15T12:00:00Z");

  test("covers this month, last month, 90 days and 12 months, today included", () => {
    expect(usageRange("this-month", now)).toEqual({ from: "2026-03-01", to: "2026-03-15" });
    expect(usageRange("last-month", now)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(usageRange("last-90-days", now)).toEqual({ from: "2025-12-16", to: "2026-03-15" });
    expect(usageRange("last-12-months", now)).toEqual({ from: "2025-03-16", to: "2026-03-15" });
  });
});

const THIS_MONTH = { period: "this-month", page: 1, size: 20 } as const;

describe("Usage page (MKT-20)", () => {
  test("shows storage, transcoded and played time and the days anything was used", async () => {
    const api = installFakeApi().on("GET", USAGE, reply(REPORT));
    const onSearchChange = vi.fn();
    const { user } = await renderInApp(<UsagePage search={THIS_MONTH} onSearchChange={onSearchChange} />);

    expect(await screen.findByText("12.5 GB-days")).toBeVisible();
    expect(screen.getAllByText("5.0 GB").length).toBeGreaterThan(0);
    expect(screen.getByText("2 h 00 min")).toBeVisible();
    expect(screen.getByText("45 min")).toBeVisible();
    expect(screen.getByText("1,234")).toBeVisible();
    expect(screen.getByText("Dec 1–3")).toBeVisible();
    // The day with nothing used is left out.
    expect(within(screen.getByRole("table", { name: "Usage per day" })).getAllByRole("row")).toHaveLength(3);

    const [request] = api.requestsTo("GET", USAGE);
    expect(request?.query.get("from")).toMatch(/^\d{4}-\d{2}-01$/);

    await user.selectOptions(screen.getByLabelText("Period"), "Last month");
    expect(onSearchChange).toHaveBeenCalledWith({ period: "last-month", page: 1, size: 20 });
  });

  test("charts the chosen measure and exports the days as CSV", async () => {
    installFakeApi().on("GET", USAGE, reply(REPORT));
    let saved: Blob | undefined;
    URL.createObjectURL = (blob) => {
      if (blob instanceof Blob) saved = blob;
      return "blob:usage";
    };
    URL.revokeObjectURL = () => undefined;
    const { user } = await renderInApp(<UsagePage search={THIS_MONTH} onSearchChange={vi.fn()} />);

    expect(await screen.findByRole("list", { name: "Minutes played per day" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Storage" }));
    expect(screen.getByRole("list", { name: "GB stored per day" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await saved?.text()).toContain("2026-12-03,5368709120,3600,2100,1200");
  });

  test("says when nothing was used", async () => {
    installFakeApi().on(
      "GET",
      USAGE,
      reply({
        ...REPORT,
        storage: { bytes: null, measuredOn: null },
        totals: { encodedSeconds: 0, deliveredSeconds: 0, views: 0, storageByteDays: 0, peakStorageBytes: null },
        daily: REPORT.daily.map((day) => ({
          ...day,
          storageBytes: null,
          encodedSeconds: 0,
          deliveredSeconds: 0,
          views: 0,
        })),
      }),
    );
    await renderInApp(<UsagePage search={THIS_MONTH} onSearchChange={vi.fn()} />);
    expect(await screen.findByText("Nothing was used in this period")).toBeVisible();
    expect(screen.getByText("Measured every hour")).toBeVisible();
  });

  test("shows no limits when none is set", async () => {
    installFakeApi().on("GET", USAGE, reply(REPORT));
    await renderInApp(<UsagePage search={THIS_MONTH} onSearchChange={vi.fn()} />);
    expect(await screen.findByText("12.5 GB-days")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Limits" })).toBeNull();
  });

  test("shows each limit with what is used of it, and says when one is reached", async () => {
    installFakeApi().on(
      "GET",
      USAGE,
      reply({
        ...REPORT,
        quotas: {
          storageBytes: 10 * 1024 ** 3,
          encodedMinutesPerMonth: 120,
          encodedSecondsThisMonth: 2 * 3600,
          liveHoursPerMonth: 100,
          liveSecondsThisMonth: 12 * 3600,
        },
      }),
    );
    await renderInApp(<UsagePage search={THIS_MONTH} onSearchChange={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Limits" })).toBeVisible();
    expect(screen.getByText("5.0 GB of 10.0 GB")).toBeVisible();
    expect(screen.getByText("12 h 00 min of 100 h 00 min")).toBeVisible();
    expect(screen.getByRole("meter", { name: "Storage" })).toHaveAttribute("aria-valuenow", "50");
    // 2 h of a 120-minute limit: reached, so new transcodes wait.
    expect(screen.getByText("2 h 00 min of 2 h 00 min")).toBeVisible();
    expect(screen.getByText("The transcoding limit of this month is reached")).toBeVisible();
    expect(screen.getByText(/New videos wait in the queue until/)).toBeVisible();
    expect(screen.queryByText(/New uploads are refused/)).toBeNull();
  });

  test("pages the days of a long period", async () => {
    const daily = Array.from({ length: 25 }, (_, index) => ({
      day: new Date(Date.UTC(2026, 10, index + 1)).toISOString().slice(0, 10),
      storageBytes: 1024 ** 3,
      encodedSeconds: 0,
      deliveredSeconds: 60,
      views: 1,
    }));
    installFakeApi().on("GET", USAGE, reply({ ...REPORT, daily }));
    const onSearchChange = vi.fn();
    const { user } = await renderInApp(<UsagePage search={THIS_MONTH} onSearchChange={onSearchChange} />);

    expect(await screen.findByText("1–20 of 25 days")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(onSearchChange).toHaveBeenCalledWith({ period: "this-month", page: 2, size: 20 });
  });

  test("is only for owners and admins", async () => {
    const api = installFakeApi();
    await renderInApp(<UsagePage search={THIS_MONTH} onSearchChange={vi.fn()} />, { role: "member" });
    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    await waitFor(() => {
      expect(api.requestsTo("GET", USAGE)).toHaveLength(0);
    });
  });
});
