// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";

import type { VideoDetail } from "#app/features/videos/types";
import { DetailsTab } from "#app/features/videos/components/details-tab";
import { VideoDetailsForm } from "#app/features/videos/components/video-details-form";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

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

const PATH = "/api/v1/videos/vid_weekly";

async function renderForm(video: VideoDetail) {
  const onDone = vi.fn();
  const view = await renderInApp(<VideoDetailsForm video={video} onDone={onDone} />);
  return { ...view, onDone };
}

function save() {
  return screen.getByRole("button", { name: "Save changes" });
}

/** The tab as the video page holds it. A trashed video has no calls to action to fetch. */
function Tab() {
  const [editing, setEditing] = useState(false);
  const video = videoDetail({ deletedAt: new Date("2026-12-01T10:00:00Z") });
  return <DetailsTab video={video} editable editing={editing} onEditingChange={setEditing} />;
}

describe("Video details form", () => {
  test("takes focus when it opens and gives it back to the button that opened it", async () => {
    const { user } = await renderInApp(<Tab />);

    await user.click(screen.getByRole("button", { name: "Edit details" }));
    expect(screen.getByRole("form", { name: "Edit details" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Edit details" })).toHaveFocus();
  });

  test("starts with the video's own details and nothing to save", async () => {
    const { user, onDone } = await renderForm(videoDetail({ description: null }));

    expect(screen.getByLabelText("Title")).toHaveValue("Weekly sync");
    expect(screen.getByLabelText("Description (optional)")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  test("saves only what changed, with the title trimmed, and closes", async () => {
    const video = videoDetail();
    const api = fakeVideoServer(video);
    const { user, onDone } = await renderForm(video);

    const title = screen.getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "  Weekly sync (final) ");
    await user.click(save());

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledOnce();
    });
    expect(api.requestsTo("PATCH", PATH).map((request) => request.body)).toEqual([{ title: "Weekly sync (final)" }]);
  });

  test("clears the description", async () => {
    const video = videoDetail();
    const api = fakeVideoServer(video);
    const { user } = await renderForm(video);

    await user.clear(screen.getByLabelText("Description (optional)"));
    await user.click(save());

    await waitFor(() => {
      expect(api.requestsTo("PATCH", PATH).map((request) => request.body)).toEqual([{ description: null }]);
    });
  });

  test("discards what was typed", async () => {
    const { user } = await renderForm(videoDetail());

    await user.type(screen.getByLabelText("Title"), " v2");
    await user.click(screen.getByRole("button", { name: "Discard" }));

    expect(screen.getByLabelText("Title")).toHaveValue("Weekly sync");
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  });

  test("says how many fields are wrong and sends nothing", async () => {
    const video = videoDetail();
    const api = fakeVideoServer(video);
    const { user } = await renderForm(video);

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "   ");
    await user.type(screen.getByLabelText("Metadata (optional)"), "winter");
    await user.click(save());

    expect(await screen.findByText("Enter a title")).toBeVisible();
    expect(screen.getByText("Line 1: write key=value")).toBeVisible();
    expect(screen.getByText("2 fields need a change before this can be saved.")).toBeVisible();
    expect(api.requestsTo("PATCH", PATH)).toHaveLength(0);
  });

  test("shows the API's reason beside the form when saving fails, and keeps the edits", async () => {
    installFakeApi().on("PATCH", "/api/v1/videos/:id", failure(403, "Only admins can change this video"));
    const { user, onDone } = await renderForm(videoDetail());

    await user.type(screen.getByLabelText("Title"), " v2");
    await user.click(save());

    expect(await screen.findByText("Only admins can change this video")).toBeVisible();
    expect(screen.getByLabelText("Title")).toHaveValue("Weekly sync v2");
    expect(onDone).not.toHaveBeenCalled();
  });

  test("writes tags as the API stores them", async () => {
    const video = videoDetail({ tags: ["weekly", "old"] });
    const api = fakeVideoServer(video);
    const { user } = await renderForm(video);

    const tags = screen.getByLabelText("Tags (optional)");
    await user.clear(tags);
    await user.type(tags, "weekly, Team  Sync");
    await user.click(save());

    await waitFor(() => {
      expect(api.requestsTo("PATCH", PATH).map((request) => request.body)).toEqual([{ tags: ["weekly", "team sync"] }]);
    });
  });

  test("makes a video public, and offers a publishing date only while it is private", async () => {
    const video = videoDetail();
    const api = fakeVideoServer(video);
    const { user } = await renderForm(video);

    expect(screen.getByLabelText("Publish date (optional)")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Visibility"), "Public");
    expect(screen.queryByLabelText("Publish date (optional)")).not.toBeInTheDocument();
    await user.click(save());

    await waitFor(() => {
      expect(api.requestsTo("PATCH", PATH).map((request) => request.body)).toEqual([{ visibility: "public" }]);
    });
  });

  test("sets the app's own data and clears it again", async () => {
    const video = videoDetail({ passthrough: "old", metadata: { tier: "gold" } });
    const api = fakeVideoServer(video);
    const { user } = await renderForm(video);

    await user.type(screen.getByLabelText("External ID (optional)"), " post_9 ");
    await user.clear(screen.getByLabelText("Passthrough (optional)"));
    await user.clear(screen.getByLabelText("Metadata (optional)"));
    await user.type(screen.getByLabelText("Metadata (optional)"), "customer_id=cus_42");
    await user.selectOptions(screen.getByLabelText("Audio description"), "Not needed");
    await user.click(save());

    await waitFor(() => {
      expect(api.requestsTo("PATCH", PATH).map((request) => request.body)).toEqual([
        {
          externalId: "post_9",
          passthrough: null,
          metadata: { customer_id: "cus_42" },
          audioDescription: "not_needed",
        },
      ]);
    });
  });
});
