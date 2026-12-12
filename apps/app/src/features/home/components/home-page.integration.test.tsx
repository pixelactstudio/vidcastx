// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { HomePage } from "#app/features/home/components/home-page";
import { CreateActionsProvider } from "#app/features/shell";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { liveStream, systemStatus, videoDetail } from "#app/test/fixtures";
import { renderInApp, TEST_ORG } from "#app/test/render";

const ROUTES = [
  "/videos",
  "/videos/$videoId",
  "/live/streams",
  "/live/streams/$liveStreamId",
  "/developers/api-keys",
  "/developers/webhooks",
  "/members",
  "/settings/system",
];

const COUNTS: Record<string, number> = { all: 12, ready: 9, queued: 1, processing: 1, failed: 1 };

function fakeHomeServer({
  liveOff = false,
  issues = [],
}: { liveOff?: boolean; issues?: ReturnType<typeof systemStatus>["issues"] } = {}) {
  const recent = [
    videoDetail({ id: "vid_1", title: "Quarterly review" }),
    videoDetail({ id: "vid_2", title: "Onboarding walkthrough", status: "processing" }),
  ];
  const api = installFakeApi()
    .on("GET", "/api/v1/videos", ({ query }) => {
      const limit = Number(query.get("limit") ?? "20");
      const total = COUNTS[query.get("status") ?? "all"] ?? 0;
      return reply({ page: 1, limit, total, nextCursor: null, videos: limit === 1 ? [] : recent });
    })
    .on("GET", "/api/v1/api-keys", reply({ keys: [] }))
    .on("GET", "/api/v1/webhooks", reply({ webhooks: [] }))
    .on("GET", "/api/v1/system/status", reply(systemStatus({ issues })))
    .on("GET", "/api/auth/organization/list-members", reply({ members: [{ id: "mem_1" }], total: 1 }));
  if (liveOff) api.on("GET", "/api/v1/live-streams", failure(404, "Not found"));
  else
    api.on(
      "GET",
      "/api/v1/live-streams",
      reply({
        page: 1,
        limit: 100,
        total: 2,
        nextCursor: null,
        liveStreams: [
          liveStream({ id: "ls_live", name: "Town hall", status: "active" }),
          liveStream({ id: "ls_idle", name: "Weekly standup" }),
        ],
      }),
    );
  return api;
}

async function renderHome() {
  return renderInApp(
    <CreateActionsProvider>
      <HomePage userName="Maya Chen" />
    </CreateActionsProvider>,
    { paths: ROUTES },
  );
}

describe("Home page", () => {
  test("greets the user and sums up the library", async () => {
    fakeHomeServer();
    await renderHome();

    expect(screen.getByRole("heading", { name: "Welcome back, Maya" })).toBeVisible();
    expect(screen.getByText(TEST_ORG.name)).toBeVisible();
    const glance = within(screen.getByRole("region", { name: "At a glance" }));
    expect(await glance.findByText("12")).toBeVisible();
    expect(await glance.findByText("9 ready to play")).toBeVisible();
    expect(glance.getByText("2")).toBeVisible();
    expect(glance.getByRole("link", { name: "Failed videos" })).toHaveAttribute("href", "/videos?status=failed");
    expect(await glance.findByText("2 live streams in all")).toBeVisible();
  });

  test("lists the newest videos and who is live", async () => {
    fakeHomeServer();
    await renderHome();

    expect(await screen.findByRole("link", { name: /Quarterly review/ })).toHaveAttribute("href", "/videos/vid_1");
    const live = within(await screen.findByRole("list", { name: "Live now" }));
    expect(live.getByText("Town hall")).toBeVisible();
    expect(live.queryByText("Weekly standup")).not.toBeInTheDocument();
  });

  test("ticks off the setup steps the organization has done", async () => {
    fakeHomeServer();
    await renderHome();

    expect(await screen.findByText("3 of 6 done")).toBeVisible();
    expect(screen.getByRole("link", { name: "Create an API key" })).toHaveAttribute("href", "/developers/api-keys");
    expect(screen.getByRole("link", { name: "Invite a teammate" })).toHaveAttribute("href", "/members");
    expect(screen.queryByRole("button", { name: "Upload your first video" })).not.toBeInTheDocument();
  });

  test("sends an owner to the System page when the server needs attention (WEB-32)", async () => {
    fakeHomeServer({
      issues: [
        {
          id: "email-off",
          severity: "warning",
          message: "Email is not configured.",
          docsPath: "/docs/self-hosting/email",
        },
      ],
    });
    await renderHome();

    expect(await screen.findByRole("link", { name: "Fix the server's setup" })).toHaveAttribute(
      "href",
      "/settings/system",
    );
    expect(screen.getByText("2 of 6 done")).toBeVisible();
  });

  test("says when live streaming is off on the server", async () => {
    fakeHomeServer({ liveOff: true });
    await renderHome();

    expect(await screen.findByText("Live streaming is off on this server")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Live now" })).not.toBeInTheDocument();
  });
});
