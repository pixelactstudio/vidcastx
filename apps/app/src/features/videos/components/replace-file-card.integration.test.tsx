// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { ReplaceFileCard } from "#app/features/videos/components/replace-file-card";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const REPLACEMENT = "/api/v1/videos/vid_weekly/replacement";

describe("Replace file card", () => {
  test("shows a pending replacement and cancels it", async () => {
    const api = installFakeApi().on("DELETE", REPLACEMENT, reply({ status: "cancelled", videoId: "vid_weekly" }));
    const video = videoDetail({ replacement: { id: "vid_new", status: "queued", failureReason: null } });
    const { user } = await renderInApp(<ReplaceFileCard video={video} />);

    expect(screen.getByRole("status")).toHaveTextContent(/New file: Queued.*keeps playing its current file/);
    await user.click(screen.getByRole("button", { name: "Cancel replacement" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", REPLACEMENT)).toHaveLength(1);
    });
  });

  test("offers no cancel or new file while the replacement is being transcoded", async () => {
    installFakeApi();
    const video = videoDetail({ replacement: { id: "vid_new", status: "processing", failureReason: null } });
    await renderInApp(<ReplaceFileCard video={video} />);

    expect(screen.getByRole("status")).toHaveTextContent("New file: Processing");
    expect(screen.queryByRole("button", { name: "Cancel replacement" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Choose file" })).not.toBeInTheDocument();
  });

  test("refuses a file that is not a video or audio file before uploading anything", async () => {
    const api = installFakeApi();
    await renderInApp(<ReplaceFileCard video={videoDetail()} />);

    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("The card has no file input");
    await userEvent
      .setup({ pointerEventsCheck: 0, applyAccept: false })
      .upload(input, new File(["notes"], "notes.txt", { type: "text/plain" }));

    expect(await screen.findByText(/Choose a video or audio file/)).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });
});
