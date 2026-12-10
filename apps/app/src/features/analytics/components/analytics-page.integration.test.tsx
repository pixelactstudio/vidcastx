// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { AnalyticsPage } from "#app/features/analytics/components/analytics-page";
import { VideoAnalyticsCard } from "#app/features/analytics/components/video-analytics-card";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const ORG_ANALYTICS = "/api/v1/organization/analytics";
const VIDEO_ANALYTICS = "/api/v1/videos/vid_launch/analytics";

const REPORT = {
  days: 7,
  from: "2026-12-04",
  totals: { views: 1234, uniqueViewers: 980, watchSeconds: 3 * 3600 + 300, completions: 617, completionRate: 0.5 },
  daily: ["04", "05", "06", "07", "08", "09", "10"].map((day, index) => ({
    day: `2026-12-${day}`,
    views: index * 10,
    uniqueViewers: index * 8,
    watchSeconds: index * 600,
    completions: index * 5,
  })),
  devices: [
    { device: "mobile", views: 800, watchSeconds: 7000 },
    { device: "desktop", views: 434, watchSeconds: 4100 },
  ],
  referrers: [
    { referrer: "blog.example.com", views: 900, watchSeconds: 8000 },
    { referrer: null, views: 334, watchSeconds: 3100 },
  ],
};

describe("Analytics page (MKT-01)", () => {
  test("shows the totals, days, devices, sites and most viewed videos, and changes the period", async () => {
    installFakeApi().on(
      "GET",
      ORG_ANALYTICS,
      reply({
        ...REPORT,
        topVideos: [
          {
            videoId: "vid_launch",
            title: "Launch keynote",
            views: 1000,
            uniqueViewers: 800,
            watchSeconds: 7200,
            completions: 500,
            completionRate: 0.5,
          },
        ],
      }),
    );
    const onDaysChange = vi.fn();
    const { user } = await renderInApp(<AnalyticsPage days={7} onDaysChange={onDaysChange} />);

    expect(await screen.findByText("1,234")).toBeVisible();
    expect(screen.getByText("3 h 05 min")).toBeVisible();
    expect(screen.getByText("50%")).toBeVisible();
    expect(within(screen.getByRole("list", { name: "Views per day" })).getAllByRole("listitem")).toHaveLength(7);
    expect(within(screen.getByRole("list", { name: "Devices" })).getByText("Phone")).toBeVisible();
    expect(within(screen.getByRole("list", { name: "Referring sites" })).getByText("Direct or unknown")).toBeVisible();
    expect(screen.getByRole("link", { name: "Launch keynote" })).toBeVisible();

    await user.selectOptions(screen.getByLabelText("Period"), "Last 90 days");
    expect(onDaysChange).toHaveBeenCalledWith(90);
  });
});

describe("Video analytics card (MKT-01)", () => {
  test("asks for the last 30 days, then for the period picked", async () => {
    const api = installFakeApi().on("GET", VIDEO_ANALYTICS, reply(REPORT));
    const { user } = await renderInApp(<VideoAnalyticsCard orgId="org_test" videoId="vid_launch" />);

    expect(await screen.findByText("1,234")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Period"), "Last 7 days");
    await waitFor(() => {
      expect(api.requestsTo("GET", VIDEO_ANALYTICS).map((request) => request.query.get("days"))).toEqual(["30", "7"]);
    });
  });
});
