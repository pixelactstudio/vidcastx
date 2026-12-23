// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, test, vi } from "vitest";

import { ClipDialog } from "#app/features/videos/components/clip-dialog";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const VIDEOS = "/api/v1/videos";

function dialog(duration: number | null) {
  return <ClipDialog video={videoDetail({ hasVideo: false, duration })} open onOpenChange={() => null} />;
}

describe("Make a clip", () => {
  test("creates a clip of part of the video and offers to open it", async () => {
    const success = vi.spyOn(toast, "success");
    const api = installFakeApi().on(
      "POST",
      VIDEOS,
      reply({ data: videoDetail({ id: "vid_clip", title: "Highlights", status: "queued" }) }),
    );
    const { user } = await renderInApp(dialog(95.4), { paths: ["/videos/$videoId"] });

    const end = await screen.findByLabelText("End");
    expect(end).toHaveValue("1:35");
    await user.clear(screen.getByLabelText("Start"));
    await user.type(screen.getByLabelText("Start"), "0:10.5");
    await user.clear(end);
    await user.type(end, "40");
    await user.type(screen.getByLabelText("Title (optional)"), "Highlights");
    await user.click(screen.getByRole("button", { name: "Create clip" }));

    await waitFor(() => {
      expect(success).toHaveBeenCalledWith("Clip queued", expect.anything());
    });
    expect(api.requestsTo("POST", VIDEOS).map((request) => request.body)).toEqual([
      { input: { videoId: "vid_weekly", start: 10.5, end: 40 }, title: "Highlights" },
    ]);
  });

  test("takes the time typed last when Enter creates the clip", async () => {
    const api = installFakeApi().on("POST", VIDEOS, reply({ data: videoDetail({ id: "vid_clip", status: "queued" }) }));
    const { user } = await renderInApp(dialog(95), { paths: ["/videos/$videoId"] });

    const end = await screen.findByLabelText("End");
    await user.clear(end);
    await user.type(end, "soon{Enter}");
    // Not a time: nothing is created, and the field shows what still counts.
    expect(end).toHaveValue("1:35");
    expect(api.requestsTo("POST", VIDEOS)).toHaveLength(0);

    await user.clear(end);
    await user.type(end, "1:30{Enter}");
    await waitFor(() => {
      expect(api.requestsTo("POST", VIDEOS)).toMatchObject([{ body: { input: { start: 0, end: 90 } } }]);
    });
  });

  test("says how long the clip is, and refuses one shorter than a second without asking the API", async () => {
    const api = installFakeApi();
    const { user } = await renderInApp(dialog(48));

    expect(await screen.findByText("48 seconds")).toBeVisible();
    await user.clear(screen.getByLabelText("End"));
    await user.type(screen.getByLabelText("End"), "0.5");
    await user.click(screen.getByRole("button", { name: "Create clip" }));

    expect(await screen.findByText("End at least 1 second after the start")).toBeVisible();
    expect(api.requestsTo("POST", VIDEOS)).toHaveLength(0);
  });

  test("moves an end of the range with the keyboard", async () => {
    installFakeApi();
    const { user } = await renderInApp(dialog(30));

    (await screen.findByRole("slider", { name: "Clip end" })).focus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");

    expect(screen.getByLabelText("End")).toHaveValue("0:28");
  });

  test("shows why the API refused", async () => {
    installFakeApi().on("POST", VIDEOS, failure(409, "The source file of this video was deleted"));
    const { user } = await renderInApp(dialog(30));

    await user.click(await screen.findByRole("button", { name: "Create clip" }));

    await waitFor(() => {
      expect(screen.getAllByText("The source file of this video was deleted")).not.toHaveLength(0);
    });
  });
});
