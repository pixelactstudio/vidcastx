// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ChaptersEditor } from "#app/features/videos/components/chapters-editor";
import { SummaryEditor } from "#app/features/videos/components/summary-editor";
import { installFakeApi, reply } from "#app/test/fake-api";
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

  test("saves the time typed last when Enter submits the chapters", async () => {
    const api = installFakeApi().on("PUT", `${VIDEO}/chapters`, reply({ status: "updated", videoId: "vid_1" }));
    const { user } = await renderInApp(
      <ChaptersEditor
        videoId="vid_1"
        chapters={[{ start: 0, title: "Intro" }]}
        duration={120}
        currentTime={0}
        onDone={vi.fn()}
      />,
    );

    const start = screen.getByLabelText("Start of chapter 1");
    await user.clear(start);
    await user.type(start, "0:12{Enter}");

    await waitFor(() => {
      expect(api.requestsTo("PUT", `${VIDEO}/chapters`).map((request) => request.body)).toEqual([
        { chapters: [{ start: 12, title: "Intro" }] },
      ]);
    });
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
