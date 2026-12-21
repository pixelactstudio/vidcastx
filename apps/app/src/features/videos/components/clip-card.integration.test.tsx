// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ClipCard } from "#app/features/videos/components/clip-card";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const VIDEOS = "/api/v1/videos";

describe("Clip card", () => {
  test("creates a clip of part of the video and links to it", async () => {
    const api = installFakeApi().on(
      "POST",
      VIDEOS,
      reply({ data: videoDetail({ id: "vid_clip", title: "Highlights", status: "queued" }) }),
    );
    const { user } = await renderInApp(<ClipCard video={videoDetail({ hasVideo: false, duration: 95.4 })} />);

    const end = screen.getByLabelText("End");
    expect(end).toHaveValue("1:35.000");
    await user.clear(screen.getByLabelText("Start"));
    await user.type(screen.getByLabelText("Start"), "0:10.5");
    await user.clear(end);
    await user.type(end, "40");
    await user.type(screen.getByLabelText("Title (optional)"), "Highlights");
    await user.click(screen.getByRole("button", { name: "Create clip" }));

    expect(await screen.findByRole("link", { name: "Highlights" })).toHaveAttribute("href", "/videos/vid_clip");
    expect(api.requestsTo("POST", VIDEOS).map((request) => request.body)).toEqual([
      { input: { videoId: "vid_weekly", start: 10.5, end: 40 }, title: "Highlights" },
    ]);
  });

  test("refuses a clip shorter than a second without asking the API", async () => {
    const api = installFakeApi();
    const { user } = await renderInApp(<ClipCard video={videoDetail({ hasVideo: false, duration: null })} />);

    await user.clear(screen.getByLabelText("End"));
    await user.type(screen.getByLabelText("End"), "0.5");
    await user.click(screen.getByRole("button", { name: "Create clip" }));

    expect(await screen.findByText("End at least 1 second after the start")).toBeVisible();
    expect(api.requestsTo("POST", VIDEOS)).toHaveLength(0);
  });

  test("moves an end of the range with the keyboard", async () => {
    installFakeApi();
    const { user } = await renderInApp(<ClipCard video={videoDetail({ hasVideo: false, duration: 30 })} />);

    screen.getByRole("slider", { name: "Clip end" }).focus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");

    expect(screen.getByLabelText("End")).toHaveValue("0:28.000");
  });

  test("shows why the API refused", async () => {
    installFakeApi().on("POST", VIDEOS, failure(409, "The source file of this video was deleted"));
    const { user } = await renderInApp(<ClipCard video={videoDetail({ hasVideo: false, duration: 30 })} />);

    await user.click(screen.getByRole("button", { name: "Create clip" }));

    await waitFor(() => {
      expect(screen.getAllByText("The source file of this video was deleted")).not.toHaveLength(0);
    });
  });
});
