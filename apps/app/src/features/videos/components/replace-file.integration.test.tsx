// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { ReplaceFileDialog, ReplacementNotice } from "#app/features/videos/components/replace-file-dialog";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const REPLACEMENT = "/api/v1/videos/vid_weekly/replacement";

describe("Replacing a file", () => {
  test("asks before cancelling a replacement that waits", async () => {
    const api = installFakeApi().on("DELETE", REPLACEMENT, reply({ status: "cancelled", videoId: "vid_weekly" }));
    const { user } = await renderInApp(
      <ReplacementNotice
        videoId="vid_weekly"
        replacement={{ id: "vid_new", status: "queued", filename: "cut-4.mov", failureReason: null }}
        canManage
      />,
    );

    expect(screen.getByText("A new file is waiting for its turn")).toBeVisible();
    expect(
      screen.getByText("cut-4.mov. The video keeps playing its current file until the new one is ready."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel replacement" }));
    expect(await screen.findByText("cut-4.mov is deleted. The video keeps its current file.")).toBeVisible();
    expect(api.requests).toHaveLength(0);
    await user.click(await screen.findByRole("button", { name: "Cancel replacement" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", REPLACEMENT)).toHaveLength(1);
    });
  });

  test("offers no cancel while the new file is being processed", async () => {
    installFakeApi();
    await renderInApp(
      <ReplacementNotice
        videoId="vid_weekly"
        replacement={{ id: "vid_new", status: "processing", filename: null, failureReason: null }}
        canManage
      />,
    );

    expect(screen.getByText("A new file is processing")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Cancel replacement" })).not.toBeInTheDocument();
  });

  test("says why a new file failed and dismisses it", async () => {
    const api = installFakeApi().on("DELETE", REPLACEMENT, reply({ status: "cancelled", videoId: "vid_weekly" }));
    const { user } = await renderInApp(
      <ReplacementNotice
        videoId="vid_weekly"
        replacement={{
          id: "vid_new",
          status: "failed",
          filename: "cut-4.mov",
          failureReason: "It could not be read as a video.",
        }}
        canManage
      />,
    );

    expect(
      screen.getByText("It could not be read as a video. The video keeps playing its current file."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", REPLACEMENT)).toHaveLength(1);
    });
  });

  test("refuses a file that is not a video or audio file before uploading anything", async () => {
    const api = installFakeApi();
    await renderInApp(<ReplaceFileDialog video={videoDetail()} open onOpenChange={() => null} />);

    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("The dialog has no file input");
    await userEvent
      .setup({ pointerEventsCheck: 0, applyAccept: false })
      .upload(input, new File(["notes"], "notes.txt", { type: "text/plain" }));

    expect(await screen.findByText("“notes.txt” is not a video or audio file")).toBeVisible();
    expect(screen.getByRole("button", { name: "Replace file" })).toBeDisabled();
    expect(api.requests).toHaveLength(0);
  });
});
