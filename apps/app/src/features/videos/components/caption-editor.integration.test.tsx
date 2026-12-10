// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { CaptionEditor } from "#app/features/videos/components/caption-editor";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const CUES = "/api/v1/videos/vid_cc/captions/en/cues";

const TRACK = {
  language: "en",
  label: "English",
  source: "uploaded",
  kind: "subtitles",
  default: false,
  forced: false,
  reviewed: true,
  reviewedAt: "2026-12-01T10:00:00.000Z",
  reviewedBy: "usr_1",
  url: "https://storage.test/en.vtt",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

function renderEditor(onClose = vi.fn()) {
  return renderInApp(
    <CaptionEditor orgId="org_1" videoId="vid_cc" language="en" currentTime={0} onSeek={vi.fn()} onClose={onClose} />,
  );
}

describe("Caption editor", () => {
  test("saves the edited cues and closes", async () => {
    const api = installFakeApi()
      .on(
        "GET",
        CUES,
        reply({ language: "en", label: "English", cues: [{ start: 1.2, end: 3.8, text: "Welcom back" }] }),
      )
      .on("PUT", CUES, reply(TRACK));
    const onClose = vi.fn();
    const { user } = await renderEditor(onClose);

    const text = await screen.findByLabelText("Text of cue 1");
    await user.clear(text);
    await user.type(text, "Welcome back ");
    await user.click(screen.getByRole("button", { name: "Save captions" }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(api.requestsTo("PUT", CUES).map((request) => request.body)).toEqual([
      { cues: [{ start: 1.2, end: 3.8, text: "Welcome back" }] },
    ]);
  });

  test("refuses a cue without text instead of saving it", async () => {
    const api = installFakeApi().on(
      "GET",
      CUES,
      reply({ language: "en", label: "English", cues: [{ start: 0, end: 2, text: "Hello" }] }),
    );
    const { user } = await renderEditor();

    await user.clear(await screen.findByLabelText("Text of cue 1"));
    await user.click(screen.getByRole("button", { name: "Save captions" }));

    expect(await screen.findByText("Cue 1 has no text")).toBeInTheDocument();
    expect(api.requestsTo("PUT", CUES)).toEqual([]);
  });
});
