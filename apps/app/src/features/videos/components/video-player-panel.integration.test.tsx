// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { VideoDetail } from "#app/features/videos/types";
import { JobLogButton, NotifyWhenReady, RenditionProgress } from "#app/features/videos/components/processing-details";
import { VideoPlayerPanel } from "#app/features/videos/components/video-player-panel";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

function renderPanel(video: VideoDetail, canManage = true) {
  const onReplace = vi.fn();
  return renderInApp(
    <VideoPlayerPanel video={video} handle={null} onTimeUpdate={vi.fn()} canManage={canManage} onReplace={onReplace} />,
  ).then((view) => ({ ...view, onReplace }));
}

describe("Video player panel", () => {
  test("shows how far the transcode is (TX-19)", async () => {
    installFakeApi();
    await renderPanel(videoDetail({ status: "processing", progress: 42 }));

    expect(screen.getByRole("heading", { name: "Processing 42%" })).toBeVisible();
    expect(screen.getByRole("progressbar", { name: "Processing" })).toHaveAttribute("aria-valuenow", "42");
  });

  test("retries a failed video from its kept source (TX-06)", async () => {
    const api = installFakeApi().on("POST", "/api/v1/videos/:id/retry", reply({ status: "queued", videoId: "vid_1" }));
    const { user } = await renderPanel(
      videoDetail({ id: "vid_1", status: "failed", failureCode: "insufficient_storage" }),
    );

    expect(screen.queryByRole("button", { name: "Replace file" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await vi.waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/videos/:id/retry")).toHaveLength(1);
    });
  });

  test("asks for another file when the file itself is the problem", async () => {
    installFakeApi();
    const { user, onReplace } = await renderPanel(videoDetail({ status: "failed", failureCode: "no_video_stream" }));

    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Replace file" }));

    expect(onReplace).toHaveBeenCalledOnce();
  });

  test("offers members no button", async () => {
    installFakeApi();
    await renderPanel(videoDetail({ status: "failed", failureCode: "timed_out" }), false);

    expect(screen.getByText("Processing stopped. An owner or admin can try again.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  test("says a taken-down video plays nowhere", async () => {
    installFakeApi();
    await renderPanel(videoDetail({ takenDownAt: new Date("2026-12-20T10:00:00Z") }));

    expect(screen.getByText("Not playing while it is taken down")).toBeVisible();
  });
});

describe("Processing details", () => {
  test("lists each rendition with its progress and the time left", async () => {
    installFakeApi();
    await renderInApp(
      <RenditionProgress
        transcode={{
          renditions: [
            { name: "1080p", progress: 100 },
            { name: "480p", progress: 64 },
            { name: "360p", progress: 0 },
          ],
          etaSeconds: 180,
          worker: "transcoder-2",
          ffmpegVersion: "7.1",
          startedAt: null,
        }}
      />,
    );

    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["1080p", "480p64%", "360p"]);
    expect(screen.getByText("About 3 min left")).toBeVisible();
  });

  test("opens the job log", async () => {
    installFakeApi().on(
      "GET",
      "/api/v1/videos/vid_1/transcode-log",
      reply({ lines: [{ at: "2026-12-21T14:02:00.000Z", message: "Encoding 1080p" }] }),
    );
    const { user } = await renderInApp(<JobLogButton video={videoDetail({ id: "vid_1", status: "processing" })} />);

    await user.click(screen.getByRole("button", { name: "View job log" }));

    expect(await screen.findByText(/Encoding 1080p/)).toBeVisible();
  });

  test("asks for an email when the video is ready", async () => {
    const path = "/api/v1/videos/vid_1/ready-notification";
    const api = installFakeApi().on("PUT", path, reply({ status: "on", videoId: "vid_1" }));
    const { user } = await renderInApp(<NotifyWhenReady video={videoDetail({ id: "vid_1", status: "processing" })} />);

    await user.click(screen.getByRole("switch", { name: "Email me when it's ready" }));

    await vi.waitFor(() => {
      expect(api.requestsTo("PUT", path).map((request) => request.body)).toEqual([{ enabled: true }]);
    });
  });
});
