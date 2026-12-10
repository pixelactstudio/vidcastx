// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ProcessingCard } from "#app/features/videos/components/processing-card";
import { ShareCard } from "#app/features/videos/components/share-card";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const TOKEN_PATH = "/api/v1/videos/:id/playback-token";

/** Which state the timeline put a step in. */
function state(step: HTMLElement) {
  return ["complete", "current", "upcoming"].find((name) => step.hasAttribute(`data-${name}`));
}

describe("Share card", () => {
  test("creates a signed link for a private video, with the chosen lifetime", async () => {
    const api = installFakeApi().on(
      "POST",
      TOKEN_PATH,
      reply({ token: "eyJ.signed.token", expiresAt: "2026-12-17T10:00:00.000Z" }),
    );
    const { user } = await renderInApp(<ShareCard video={videoDetail()} />);

    expect(screen.queryByLabelText("Public link")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Expires after"), "7 days");
    await user.click(screen.getByRole("button", { name: "Create signed link" }));

    expect(await screen.findByLabelText("Signed watch link")).toHaveValue(
      "http://localhost:4000/v/pb_weekly?token=eyJ.signed.token",
    );
    expect(screen.getByLabelText("Signed embed URL")).toHaveValue(
      "http://localhost:4000/embed/pb_weekly?token=eyJ.signed.token",
    );
    expect(screen.getByText(/^Works until Dec 17, 2026/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Create another" })).toBeVisible();
    expect(api.requestsTo("POST", TOKEN_PATH).map((request) => [request.path, request.body])).toEqual([
      ["/api/v1/videos/vid_weekly/playback-token", { ttlSeconds: 604_800 }],
    ]);
  });

  test("offers no signed link until the video is ready", async () => {
    installFakeApi();
    await renderInApp(<ShareCard video={videoDetail({ status: "processing" })} />);

    expect(screen.getByLabelText("Playback ID")).toHaveValue("pb_weekly");
    expect(screen.queryByRole("button", { name: "Create signed link" })).not.toBeInTheDocument();
  });

  test("shows the public link of a public video and no signed link", async () => {
    installFakeApi();
    await renderInApp(<ShareCard video={videoDetail({ visibility: "public", playbackPolicy: "public" })} />);

    expect(screen.getByLabelText("Public link")).toHaveValue("http://localhost:4000/v/pb_weekly");
    expect(screen.queryByRole("button", { name: "Create signed link" })).not.toBeInTheDocument();
  });
});

describe("Processing card", () => {
  test("marks the steps done, the current one, and those still to come", async () => {
    installFakeApi();
    await renderInApp(
      <ProcessingCard videoId="vid_1" status="processing" failureReason={null} progress={null} canRetry />,
    );

    const steps = within(screen.getByRole("list", { name: "Processing steps" })).getAllByRole("listitem");
    expect(steps.map((step) => state(step))).toEqual(["complete", "complete", "current", "upcoming"]);
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringContaining("Upload"),
      expect.stringContaining("Queue"),
      expect.stringContaining("Transcod"),
      expect.stringContaining("Ready"),
    ]);
  });

  test("puts the failure reason on the step that failed", async () => {
    installFakeApi();
    await renderInApp(
      <ProcessingCard
        videoId="vid_1"
        status="failed"
        failureReason="The file has no video stream."
        progress={null}
        canRetry={false}
      />,
    );

    expect(screen.getByText("Processing failed")).toBeVisible();
    expect(screen.getByText("The file has no video stream.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  test("retries a failed video from its kept source (TX-06)", async () => {
    const api = installFakeApi().on("POST", "/api/v1/videos/:id/retry", reply({ status: "queued", videoId: "vid_1" }));
    const { user } = await renderInApp(
      <ProcessingCard videoId="vid_1" status="failed" failureReason="Processing timed out" progress={null} canRetry />,
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await vi.waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/videos/:id/retry")).toHaveLength(1);
    });
  });

  test("shows how far the transcode is (TX-19)", async () => {
    installFakeApi();
    await renderInApp(
      <ProcessingCard videoId="vid_1" status="processing" failureReason={null} progress={42} canRetry />,
    );

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "42");
  });

  test("offers no retry while the video is still processing", async () => {
    installFakeApi();
    await renderInApp(
      <ProcessingCard videoId="vid_1" status="processing" failureReason={null} progress={null} canRetry />,
    );

    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });
});
