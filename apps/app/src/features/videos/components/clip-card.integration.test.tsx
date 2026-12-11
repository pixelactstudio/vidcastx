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
    const { user } = await renderInApp(<ClipCard videoId="vid_weekly" duration={95.4} />);

    const end = screen.getByLabelText("End (seconds)");
    expect(end).toHaveValue("95");
    await user.clear(screen.getByLabelText("Start (seconds)"));
    await user.type(screen.getByLabelText("Start (seconds)"), "10.5");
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
    const { user } = await renderInApp(<ClipCard videoId="vid_weekly" duration={null} />);

    await user.type(screen.getByLabelText("End (seconds)"), "0.5");
    await user.click(screen.getByRole("button", { name: "Create clip" }));

    expect(await screen.findByText("End at least 1 second after the start")).toBeVisible();
    expect(api.requestsTo("POST", VIDEOS)).toHaveLength(0);
  });

  test("shows why the API refused", async () => {
    installFakeApi().on("POST", VIDEOS, failure(409, "The source file of this video was deleted"));
    const { user } = await renderInApp(<ClipCard videoId="vid_weekly" duration={30} />);

    await user.click(screen.getByRole("button", { name: "Create clip" }));

    await waitFor(() => {
      expect(screen.getAllByText("The source file of this video was deleted")).not.toHaveLength(0);
    });
  });
});
