// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { AnalyticsPage } from "#app/features/analytics/components/analytics-page";
import { VideoAnalytics } from "#app/features/analytics/components/video-analytics";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const ORG_ANALYTICS = "/api/v1/organization/analytics";
const VIDEO_ANALYTICS = "/api/v1/videos/vid_launch/analytics";

const REPORT = {
  days: 7,
  from: "2026-12-04",
  totals: { views: 1234, uniqueViewers: 980, watchSeconds: 3 * 3600 + 300, completions: 617, completionRate: 0.5 },
  previousTotals: { views: 1100, uniqueViewers: 980, watchSeconds: 0, completions: 500, completionRate: 0.45 },
  countries: [{ country: "PT", views: 700 }],
  annotations: [{ id: "ann_1", day: "2026-12-08", label: "Newsletter send", videoId: null }],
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
            duration: 768,
            thumbnailUrl: null,
            views: 1000,
            uniqueViewers: 800,
            watchSeconds: 7200,
            completions: 500,
            completionRate: 0.5,
          },
        ],
      }),
    );
    const onRangeChange = vi.fn();
    const { user } = await renderInApp(<AnalyticsPage range="7" onRangeChange={onRangeChange} />);

    expect(await screen.findByText("1,234")).toBeVisible();
    expect(screen.getByText("3 h 05 min")).toBeVisible();
    expect(screen.getByText("50%")).toBeVisible();
    expect(screen.getByText("+12.2%")).toBeVisible();
    expect(screen.getByText("+5 pts")).toBeVisible();
    expect(within(screen.getByRole("list", { name: "Views per day" })).getAllByRole("listitem")).toHaveLength(7);
    expect(screen.getByText("Tue, Dec 8, 40 views, Newsletter send")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Countries" })).getByText("Portugal")).toBeVisible();
    expect(within(screen.getByRole("list", { name: "Devices" })).getByText("Phone")).toBeVisible();
    expect(within(screen.getByRole("list", { name: "Referring sites" })).getByText("Direct or unknown")).toBeVisible();
    expect(screen.getByRole("link", { name: "Launch keynote" })).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "90 days" }));
    expect(onRangeChange).toHaveBeenCalledWith("90");
  });
});

describe("Video analytics (MKT-01)", () => {
  const video = {
    videoId: "vid_launch",
    title: "Launch keynote",
    duration: 100,
    uploadedAt: new Date("2025-01-05T10:00:00Z"),
    chapters: [],
    canAnnotate: true,
  };

  test("asks for the last 30 days, then for everything", async () => {
    const api = installFakeApi().on("GET", VIDEO_ANALYTICS, reply({ ...REPORT, retention: [] }));
    const { user } = await renderInApp(<VideoAnalytics {...video} />);

    expect(await screen.findByText("1,234")).toBeVisible();
    expect(screen.getByText("60 today")).toBeVisible();
    expect(screen.getByText("About 9 s a view")).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "All time" }));

    await waitFor(() => {
      expect(api.requestsTo("GET", VIDEO_ANALYTICS).map((request) => request.query.toString())).toEqual([
        "days=30",
        "range=all",
      ]);
    });
  });

  test("looks back one week at a video just uploaded", async () => {
    const api = installFakeApi().on("GET", VIDEO_ANALYTICS, reply({ ...REPORT, retention: [] }));
    await renderInApp(<VideoAnalytics {...video} uploadedAt={new Date()} />);

    expect(await screen.findByText("1,234")).toBeVisible();
    expect(api.requestsTo("GET", VIDEO_ANALYTICS).map((request) => request.query.toString())).toEqual(["days=7"]);
  });

  test("shows how long people stay, and notes what happened on a day", async () => {
    const notes = "/api/v1/organization/analytics/annotations";
    const api = installFakeApi()
      .on("GET", VIDEO_ANALYTICS, reply({ ...REPORT, retention: [{ watching: 0.78, rewatched: 0.09 }] }))
      .on("POST", notes, reply({ id: "ann_2", day: "2026-12-10", label: "Launch", videoId: "vid_launch" }));
    const { user } = await renderInApp(<VideoAnalytics {...video} />);

    expect(await screen.findByText("0:00, 78% watching, Rewatched by 9% of viewers")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add note" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("What happened"), "Launch");
    await user.click(dialog.getByRole("button", { name: "Add note" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", notes).map((request) => request.body)).toEqual([
        { day: "2026-12-10", label: "Launch", videoId: "vid_launch" },
      ]);
    });
  });
});
