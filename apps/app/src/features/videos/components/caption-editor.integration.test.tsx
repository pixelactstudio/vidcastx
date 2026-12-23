// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { CaptionTrack } from "#app/features/videos/types";
import type { FakeReply } from "#app/test/fake-api";
import { CaptionEditor } from "#app/features/videos/components/caption-editor";
import { deferred } from "#app/test/deferred";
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

const TRACKS: CaptionTrack[] = [
  {
    language: "en",
    label: "English",
    source: "uploaded",
    kind: "subtitles",
    default: false,
    forced: false,
    reviewed: true,
    reviewedAt: new Date("2026-12-01T10:00:00Z"),
    reviewedBy: "usr_1",
    url: "https://storage.test/en.vtt",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
  },
];

function renderEditor() {
  return renderInApp(
    <CaptionEditor
      orgId="org_1"
      videoId="vid_cc"
      tracks={TRACKS}
      language="en"
      onLanguageChange={vi.fn()}
      currentTime={0}
      onSeek={vi.fn()}
      onClose={vi.fn()}
    />,
  );
}

describe("Caption editor", () => {
  test("saves the edited cues and has nothing more to save", async () => {
    const api = installFakeApi()
      .on(
        "GET",
        CUES,
        reply({ language: "en", label: "English", cues: [{ start: 1.2, end: 3.8, text: "Welcom back" }] }),
      )
      .on("PUT", CUES, reply(TRACK));
    const { user } = await renderEditor();
    expect(screen.getByRole("region", { name: "Edit captions" })).toHaveFocus();

    // The player is before the cue, so none is open yet.
    await user.click(await screen.findByRole("button", { name: /Edit cue 1/ }));
    const text = screen.getByLabelText("Text of cue 1");
    await user.clear(text);
    await user.type(text, "Welcome back ");
    await user.click(screen.getByRole("button", { name: "Save captions" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save captions" })).toBeDisabled();
    });
    expect(api.requestsTo("PUT", CUES).map((request) => request.body)).toEqual([
      { cues: [{ start: 1.2, end: 3.8, text: "Welcome back" }] },
    ]);
  });

  test("keeps what is typed while a save is on its way", async () => {
    const held = deferred<FakeReply>();
    const api = installFakeApi()
      .on("GET", CUES, reply({ language: "en", label: "English", cues: [{ start: 0, end: 2, text: "Hello" }] }))
      .on("PUT", CUES, async () => held.promise);
    const { user } = await renderEditor();
    const text = await screen.findByLabelText("Text of cue 1");

    await user.type(text, " there");
    await user.click(screen.getByRole("button", { name: "Save captions" }));
    await user.type(text, ", all");
    held.resolve(reply(TRACK));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save captions" })).toBeEnabled();
    });
    expect(text).toHaveValue("Hello there, all");
    await user.click(screen.getByRole("button", { name: "Save captions" }));
    await waitFor(() => {
      expect(api.requestsTo("PUT", CUES).map((request) => request.body)).toEqual([
        { cues: [{ start: 0, end: 2, text: "Hello there" }] },
        { cues: [{ start: 0, end: 2, text: "Hello there, all" }] },
      ]);
    });
  });

  test("finds a line by its words", async () => {
    installFakeApi().on(
      "GET",
      CUES,
      reply({
        language: "en",
        label: "English",
        cues: [
          { start: 0, end: 2, text: "Hello" },
          { start: 2, end: 4, text: "Pricing next" },
        ],
      }),
    );
    const { user } = await renderEditor();

    await screen.findByLabelText("Text of cue 1");
    await user.click(screen.getByRole("button", { name: "Find in captions" }));
    await user.type(screen.getByLabelText("Words to find"), "pric");

    // The cue playing at the start is open; the other one that is left matches.
    expect(screen.getByRole("button", { name: /Edit cue 2:.*Pricing next/ })).toBeVisible();
  });

  test("asks before closing over changes", async () => {
    installFakeApi().on(
      "GET",
      CUES,
      reply({ language: "en", label: "English", cues: [{ start: 0, end: 2, text: "Hello" }] }),
    );
    const { user } = await renderEditor();

    await user.type(await screen.findByLabelText("Text of cue 1"), "!");
    await user.click(screen.getByRole("button", { name: "Close the caption editor" }));

    expect(await screen.findByRole("alertdialog", { name: "Leave without saving?" })).toBeVisible();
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
