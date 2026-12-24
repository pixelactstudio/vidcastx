// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { HomePage } from "#app/features/home/components/home-page";
import { CreateActionsProvider } from "#app/features/shell";
import { installFakeApi, reply } from "#app/test/fake-api";
import { systemStatus, videoDetail } from "#app/test/fixtures";
import { renderInApp, TEST_ORG } from "#app/test/render";

const ROUTES = [
  "/videos",
  "/videos/$videoId",
  "/live/$liveStreamId",
  "/developers/api-keys",
  "/developers/webhooks",
  "/developers/webhooks/new",
  "/members",
  "/reports",
  "/settings/system",
];

const NOTHING = { count: 0, items: [] };

const ATTENTION = {
  total: 6,
  failedVideos: {
    count: 1,
    items: [
      {
        id: "vid_broken",
        title: "IMG_4471.MOV",
        thumbnailUrl: null,
        failureReason: "The file has no video track",
        failureCode: "no_video_stream",
        folder: { id: "fld_1", name: "Exhibition films" },
        createdAt: "2026-12-04T10:00:00.000Z",
      },
    ],
  },
  unreadCaptions: NOTHING,
  pendingReviews: {
    count: 3,
    oldestRequestedAt: "2026-12-03T10:00:00.000Z",
    items: [{ id: "vid_1", title: "Quarterly review", thumbnailUrl: null, requestedAt: null, requestedBy: null }],
  },
  openReports: {
    count: 2,
    items: [],
  },
};

const HOME = {
  attention: ATTENTION,
  inProgress: {
    count: 2,
    items: [
      { id: "vid_2", title: "Low tide walk", thumbnailUrl: null, status: "processing", progress: 64 },
      { id: "vid_3", title: "Tide talk", thumbnailUrl: null, status: "queued", progress: null, queuePosition: 1 },
    ],
  },
  liveNow: {
    count: 1,
    items: [
      { id: "ls_live", name: "Town hall", playbackId: "pb_live", status: "active", startedAt: null, viewers: 12 },
    ],
  },
};

function fakeHomeServer({ videos = 12, home = HOME }: { videos?: number; home?: object } = {}) {
  const recent = videos === 0 ? [] : [videoDetail({ id: "vid_1", title: "Quarterly review" })];
  return installFakeApi()
    .on("GET", "/api/v1/home", reply(home))
    .on("GET", "/api/v1/videos", reply({ page: 1, limit: 6, total: videos, storedBytes: 0, videos: recent }))
    .on("GET", "/api/v1/api-keys", reply({ keys: [] }))
    .on("GET", "/api/v1/webhooks", reply({ webhooks: [] }))
    .on("GET", "/api/v1/system/status", reply(systemStatus({ issues: [] })))
    .on(
      "GET",
      "/api/auth/organization/list-members",
      reply({
        members: [{ id: "mem_1", role: "owner", user: { id: "usr_1", name: "Maya Chen", email: "maya@example.test" } }],
        total: 1,
      }),
    )
    .on("GET", "/api/v1/live-streams", reply({ page: 1, limit: 100, total: 0, nextCursor: null, liveStreams: [] }));
}

async function renderHome(role: "owner" | "viewer" = "owner") {
  return renderInApp(
    <CreateActionsProvider>
      <HomePage userName="Maya Chen" />
    </CreateActionsProvider>,
    { paths: ROUTES, role },
  );
}

describe("Home page", () => {
  test("says what needs attention, with the way to deal with it", async () => {
    fakeHomeServer();
    await renderHome();

    const attention = within(await screen.findByRole("list", { name: "Needs attention" }));
    expect(attention.getByRole("link", { name: "IMG_4471.MOV failed" })).toHaveAttribute("href", "/videos/vid_broken");
    expect(attention.getByText(/The file has no video track · Exhibition films · Dec 4/)).toBeInTheDocument();
    expect(attention.getByRole("button", { name: "Replace file" })).toBeInTheDocument();
    expect(attention.getByText("3 videos wait for your review")).toBeInTheDocument();
    expect(attention.getByRole("link", { name: "Review" })).toHaveAttribute("href", "/videos?review=pending");
    expect(attention.getByRole("link", { name: "Open reports" })).toHaveAttribute("href", "/reports");
  });

  test("shows what is in progress, who is live and the newest videos", async () => {
    fakeHomeServer();
    await renderHome();

    const running = within(await screen.findByRole("list", { name: "In progress" }));
    expect(running.getByText("Processing 64%")).toBeInTheDocument();
    expect(running.getByText("Queued, next in line")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Live now" })).getByText("12 watching")).toBeInTheDocument();
    const recent = within(await screen.findByRole("list", { name: "Recent videos" }));
    expect(recent.getByRole("link", { name: "Quarterly review" })).toHaveAttribute("href", "/videos/vid_1");
    expect(screen.getByRole("link", { name: "All 12 videos" })).toHaveAttribute("href", "/videos");
  });

  test("walks through the setup before the first video", async () => {
    fakeHomeServer({ videos: 0, home: { attention: null, inProgress: NOTHING, liveNow: null } });
    await renderHome();

    expect(await screen.findByRole("heading", { name: "Welcome, Maya" })).toBeInTheDocument();
    expect(
      screen.getByText(`${TEST_ORG.name} has no videos yet. Start with one, the rest can wait.`),
    ).toBeInTheDocument();
    expect(await screen.findByText("1 of 6 done")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an API key" })).toHaveAttribute("href", "/developers/api-keys");
    expect(screen.getByRole("link", { name: "Add a webhook endpoint" })).toHaveAttribute(
      "href",
      "/developers/webhooks/new",
    );
    expect(screen.getByRole("link", { name: "Invite a teammate" })).toHaveAttribute("href", "/members");
  });

  test("gives a viewer the new videos and nothing to change", async () => {
    fakeHomeServer({ home: { attention: null, inProgress: NOTHING, liveNow: null } });
    await renderHome("viewer");

    expect(await screen.findByRole("list", { name: "New videos" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All videos" })).toHaveAttribute("href", "/videos");
    expect(screen.queryByRole("button", { name: "Upload" })).not.toBeInTheDocument();
    expect(screen.queryByText("Needs attention")).not.toBeInTheDocument();
    expect(screen.queryByText("Build with the API")).not.toBeInTheDocument();
  });
});
