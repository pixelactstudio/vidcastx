// @vitest-environment jsdom
import { useQuery } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { VideoDetail } from "#app/features/videos/types";
import { videoQueryOptions } from "#app/features/videos/api/video-queries";
import { VideoDetailsForm } from "#app/features/videos/components/video-details-form";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp, TEST_ORG } from "#app/test/render";

/** A fake API where `PATCH /v1/videos/:id` applies the changes it is sent and `GET` returns the result, as the real one does. */
function fakeVideoServer(video: VideoDetail) {
  let current = video;
  return installFakeApi()
    .on("GET", "/api/v1/videos/:id", () => reply(current))
    .on("PATCH", "/api/v1/videos/:id", ({ body }) => {
      current = { ...current, ...(typeof body === "object" && body !== null ? body : {}) };
      return reply(current);
    });
}

/** The form as the video page mounts it: fed by the video query, which a save refreshes. */
function LoadedVideoDetailsForm({ videoId }: { videoId: string }) {
  const video = useQuery(videoQueryOptions(TEST_ORG.id, videoId));
  return video.data ? <VideoDetailsForm video={video.data} /> : null;
}

describe("Video details form", () => {
  test("starts with the video's own details and nothing to save", async () => {
    await renderInApp(<VideoDetailsForm video={videoDetail({ description: null, visibility: "public" })} />);

    expect(screen.getByLabelText("Title")).toHaveValue("Weekly sync");
    expect(screen.getByLabelText("Description")).toHaveValue("");
    expect(screen.getByLabelText("Visibility")).toHaveValue("public");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  test("saves only what changed, with the title trimmed", async () => {
    const video = videoDetail();
    const api = fakeVideoServer(video);
    const { user } = await renderInApp(<VideoDetailsForm video={video} />);

    const title = screen.getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "  Weekly sync (final) ");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/videos/vid_weekly").map((request) => request.body)).toEqual([
        { title: "Weekly sync (final)" },
      ]);
    });
  });

  test("makes a video public and clears its description", async () => {
    const video = videoDetail();
    const api = fakeVideoServer(video);
    const { user } = await renderInApp(<VideoDetailsForm video={video} />);

    await user.clear(screen.getByLabelText("Description"));
    await user.selectOptions(screen.getByLabelText("Visibility"), "Public (anyone with the link)");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/videos/vid_weekly").map((request) => request.body)).toEqual([
        { description: null, visibility: "public" },
      ]);
    });
  });

  test("disables saving again once the changes are saved", async () => {
    const video = videoDetail();
    fakeVideoServer(video);
    const { user } = await renderInApp(<LoadedVideoDetailsForm videoId={video.id} />);

    await user.type(await screen.findByLabelText("Title"), " v2");
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    });
    expect(screen.getByLabelText("Title")).toHaveValue("Weekly sync v2");
  });

  test("asks for a title and sends nothing when it is blank", async () => {
    const video = videoDetail();
    const api = fakeVideoServer(video);
    const { user } = await renderInApp(<VideoDetailsForm video={video} />);

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "   ");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Enter a title")).toBeVisible();
    expect(api.requestsTo("PATCH", "/api/v1/videos/vid_weekly")).toHaveLength(0);
  });

  test("refuses a title over 200 characters", async () => {
    const video = videoDetail();
    const api = fakeVideoServer(video);
    const { user } = await renderInApp(<VideoDetailsForm video={video} />);

    await user.type(screen.getByLabelText("Title"), "x".repeat(200));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Use at most 200 characters")).toBeVisible();
    expect(api.requestsTo("PATCH", "/api/v1/videos/vid_weekly")).toHaveLength(0);
  });

  test("shows the API's reason beside the form when saving fails, and keeps the edits", async () => {
    const video = videoDetail();
    installFakeApi().on("PATCH", "/api/v1/videos/:id", failure(403, "Only admins can change this video"));
    const { user } = await renderInApp(<VideoDetailsForm video={video} />);

    await user.type(screen.getByLabelText("Title"), " v2");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Only admins can change this video")).toBeVisible();
    expect(screen.getByLabelText("Title")).toHaveValue("Weekly sync v2");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  test("sets the developer fields and clears them again", async () => {
    const video = videoDetail({ passthrough: "old" });
    const api = fakeVideoServer(video);
    const { user } = await renderInApp(<VideoDetailsForm video={video} />);

    // Open because the video already carries a passthrough.
    expect(screen.getByLabelText("Passthrough")).toHaveValue("old");
    await user.type(screen.getByLabelText("External ID"), " post_9 ");
    await user.clear(screen.getByLabelText("Passthrough"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/videos/vid_weekly").map((request) => request.body)).toEqual([
        { externalId: "post_9", passthrough: null },
      ]);
    });
  });

  test("keeps the developer fields folded away until asked", async () => {
    const { user } = await renderInApp(<VideoDetailsForm video={videoDetail()} />);

    expect(screen.queryByLabelText("External ID")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Developer fields" }));
    expect(screen.getByLabelText("External ID")).toHaveValue("");
  });

  test("saves tags and the audio description", async () => {
    const video = videoDetail({ tags: ["weekly"] });
    const api = fakeVideoServer(video);
    const { user } = await renderInApp(<VideoDetailsForm video={video} />);

    expect(screen.getByLabelText("Tags")).toHaveValue("weekly");
    await user.type(screen.getByLabelText("Tags"), ", Team Sync");
    await user.selectOptions(screen.getByLabelText("Audio description"), "Not needed (nothing visual to describe)");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/videos/vid_weekly").map((request) => request.body)).toEqual([
        { tags: ["weekly", "team sync"], audioDescription: "not_needed" },
      ]);
    });
  });

  test("offers a publishing time only for private videos", async () => {
    await renderInApp(<VideoDetailsForm video={videoDetail({ visibility: "public" })} />);
    expect(screen.queryByLabelText("Publish on")).not.toBeInTheDocument();
  });
});
