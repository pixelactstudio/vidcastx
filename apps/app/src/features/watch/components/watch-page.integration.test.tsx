// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { PlaybackInfo, ViewerPage } from "#app/features/watch/api/playback.functions";
import { WatchPage } from "#app/features/watch/components/watch-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

vi.mock("@vidcastx/player/react", () => ({ VidcastxPlayer: () => <div /> }));

const playback: PlaybackInfo = {
  playbackId: "pb_talk",
  title: "Why we self-host",
  description: "Costs and control",
  status: "ready",
  duration: 768,
  resolution: "1080p",
  aspectRatio: "16:9",
  posterUrl: null,
  previewUrl: null,
  playbackUrl: "http://localhost:4001/api/v1/playback/pb_talk/master.m3u8",
  storyboardUrl: null,
  createdAt: new Date("2026-12-12T00:00:00Z"),
  views: 3412,
  tags: ["pricing"],
  summary: "Predictable costs.",
  chapters: [{ start: 0, title: "Intro" }],
  captions: [],
  hasVideo: true,
  downloads: [],
  live: false,
  liveStatus: null,
  liveLatency: null,
  dvrWindowSeconds: null,
  startedAt: null,
  lastSessionEndedAt: null,
  recordingPlaybackId: null,
  recordingToken: null,
  webrtcUrl: null,
};

function viewerPage(token?: string): ViewerPage {
  return { playbackId: "pb_talk", load: { ok: true, playback }, settings: null, token };
}

async function renderWatch(token?: string) {
  installFakeApi()
    .on("GET", "/api/v1/playback/pb_talk/transcript", failure(404, "No transcript"))
    .on("GET", "/api/v1/playback/pb_talk/progress", failure(404, "No progress"));
  return renderInApp(<WatchPage page={viewerPage(token)} startAt={undefined} onUnlock={vi.fn()} />);
}

describe("WatchPage", () => {
  test("shows views, tags, chapters and the summary", async () => {
    const { user } = await renderWatch();

    expect(screen.getByRole("heading", { name: "Why we self-host" })).toBeVisible();
    expect(screen.getByText("3,412 views")).toBeVisible();
    expect(within(screen.getByRole("list", { name: "Tags" })).getByText("#pricing")).toBeVisible();
    expect(screen.getByRole("button", { name: /Intro/ })).toBeVisible();

    await user.click(screen.getByRole("tab", { name: "Summary" }));

    expect(await screen.findByText("Predictable costs.")).toBeVisible();
  });

  test("hands out no link for a signed video", async () => {
    await renderWatch("eyJ.token");

    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Embed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy link" })).not.toBeInTheDocument();
  });

  test("offers another account to someone who is not a member", async () => {
    installFakeApi().on("POST", "/api/auth/sign-out", reply({ success: true }));
    const page: ViewerPage = {
      playbackId: "pb_talk",
      load: { ok: false, failure: "members-only" },
      settings: null,
      token: undefined,
    };
    const { user, router, queryClient } = await renderInApp(
      <WatchPage page={page} startAt={undefined} onUnlock={vi.fn()} />,
      { paths: ["/sign-in"] },
    );
    queryClient.setQueryData(["org", "org_test", "library"], ["secret"]);

    expect(screen.getByRole("heading", { name: "This video is for members only" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Sign in with another account" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/sign-in");
    });
    // The next person in this tab starts with nothing of this one's.
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  test("lets the viewer ask again for a video that is not ready", async () => {
    installFakeApi();
    const page: ViewerPage = {
      playbackId: "pb_talk",
      load: { ok: false, failure: "not-ready" },
      settings: null,
      token: undefined,
    };
    await renderInApp(<WatchPage page={page} startAt={undefined} onUnlock={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
