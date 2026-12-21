// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ChaptersEditor } from "#app/features/videos/components/chapters-editor";
import { PosterCard } from "#app/features/videos/components/poster-card";
import { SummaryEditor } from "#app/features/videos/components/summary-editor";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const VIDEO = "/api/v1/videos/vid_1";

describe("editing what the AI wrote", () => {
  test("saves chapters in order, with a new one from where the player is", async () => {
    const api = installFakeApi().on("PUT", `${VIDEO}/chapters`, reply({ status: "updated", videoId: "vid_1" }));
    const onDone = vi.fn();
    const { user } = await renderInApp(
      <ChaptersEditor
        videoId="vid_1"
        chapters={[
          { start: 0, title: "Intro" },
          { start: 90, title: "Q&A" },
        ]}
        duration={120}
        currentTime={45}
        onDone={onDone}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add a chapter here" }));
    await user.click(screen.getByRole("button", { name: "Save chapters" }));
    expect(await screen.findByText("Give every chapter a title")).toBeVisible();

    await user.type(screen.getByLabelText("Title of chapter 3"), "Pricing");
    await user.click(screen.getByRole("button", { name: "Save chapters" }));

    await waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
    expect(api.requestsTo("PUT", `${VIDEO}/chapters`).map((request) => request.body)).toEqual([
      {
        chapters: [
          { start: 0, title: "Intro" },
          { start: 45, title: "Pricing" },
          { start: 90, title: "Q&A" },
        ],
      },
    ]);
  });

  test("saves the summary with one key point per line", async () => {
    const api = installFakeApi().on("PUT", `${VIDEO}/summary`, reply({ status: "updated", videoId: "vid_1" }));
    const { user } = await renderInApp(
      <SummaryEditor
        videoId="vid_1"
        summary={{ short: "Short", text: "Long", keyPoints: ["One"], topics: [] }}
        onDone={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText("Key points"), "{Enter} Two {Enter}");
    await user.click(screen.getByRole("button", { name: "Save summary" }));

    await waitFor(() => {
      expect(api.requestsTo("PUT", `${VIDEO}/summary`).map((request) => request.body)).toEqual([
        { short: "Short", text: "Long", keyPoints: ["One", "Two"] },
      ]);
    });
  });
});

describe("Poster card", () => {
  test("uploads an image, and refuses a file that is not one", async () => {
    const api = installFakeApi().on("POST", `${VIDEO}/poster`, reply({ status: "updated", videoId: "vid_1" }));
    const { user } = await renderInApp(<PosterCard video={videoDetail({ id: "vid_1" })} />);
    const input = screen.getByLabelText("Poster image");

    await user.upload(input, new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(await screen.findByText("Choose a JPEG, PNG or WebP image")).toBeVisible();
    expect(api.requests).toHaveLength(0);

    await user.upload(input, new File(["x"], "poster.png", { type: "image/png" }));
    await waitFor(() => {
      expect(api.requestsTo("POST", `${VIDEO}/poster`)).toHaveLength(1);
    });
  });

  test("saves the time the frame is taken at", async () => {
    const api = installFakeApi().on("PATCH", VIDEO, reply(videoDetail({ id: "vid_1" })));
    const { user } = await renderInApp(<PosterCard video={videoDetail({ id: "vid_1" })} />);

    await user.type(screen.getByLabelText("Poster time"), "0:12.5");
    await user.click(screen.getByRole("button", { name: "Save poster time" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", VIDEO).map((request) => request.body)).toEqual([{ posterTime: 12.5 }]);
    });
  });
});
