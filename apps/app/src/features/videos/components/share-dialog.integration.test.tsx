// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ShareDialog } from "#app/features/videos/components/share-dialog";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const LINKS_PATH = "/api/v1/videos/:id/share-links";

describe("Share dialog", () => {
  test("creates a named signed link for a private video, shown once", async () => {
    const api = installFakeApi().on(
      "POST",
      LINKS_PATH,
      reply({
        id: "shl_1",
        playbackId: "pb_weekly",
        label: "Acme review",
        expiresAt: "2026-12-17T10:00:00.000Z",
        revokedAt: null,
        createdAt: "2026-12-10T10:00:00.000Z",
        createdBy: null,
        token: "eyJ.signed.token",
      }),
    );
    const { user } = await renderInApp(
      <ShareDialog video={videoDetail()} access="token" currentTime={0} open onOpenChange={vi.fn()} />,
    );

    await user.type(screen.getByLabelText("Name (optional)"), " Acme review ");
    await user.selectOptions(screen.getByLabelText("Works for"), "1 day");
    await user.click(screen.getByRole("button", { name: "Create signed link" }));

    const created = within(await screen.findByRole("alertdialog", { name: "Signed links created" }));
    expect(created.getByLabelText("Watch link")).toHaveValue(
      "http://localhost:4000/v/pb_weekly?token=eyJ.signed.token",
    );
    expect(created.getByLabelText("Embed link")).toHaveValue(
      "http://localhost:4000/embed/pb_weekly?token=eyJ.signed.token",
    );
    expect(created.getByText(/^Works until Dec 17, 2026/)).toBeVisible();
    expect(api.requestsTo("POST", LINKS_PATH).map((request) => request.body)).toEqual([
      { ttlSeconds: 86_400, label: "Acme review" },
    ]);
  });

  test("opens and says so when it is not known who may watch", async () => {
    installFakeApi();
    const onRetryAccess = vi.fn();
    const { user } = await renderInApp(
      <ShareDialog
        video={videoDetail()}
        access={undefined}
        accessError={new TypeError("Failed to fetch")}
        onRetryAccess={onRetryAccess}
        currentTime={0}
        open
        onOpenChange={vi.fn()}
      />,
    );

    const dialog = within(screen.getByRole("dialog", { name: "Share this video" }));
    expect(dialog.getByText("Could not load who may watch")).toBeVisible();
    expect(dialog.queryByLabelText("Link")).not.toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Try again" }));
    expect(onRetryAccess).toHaveBeenCalledOnce();
  });

  test("offers no signed link until the video is ready", async () => {
    installFakeApi();
    await renderInApp(
      <ShareDialog
        video={videoDetail({ status: "processing" })}
        access="token"
        currentTime={0}
        open
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByText("A signed link can be made once the video is ready.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create signed link" })).not.toBeInTheDocument();
  });

  test("puts the start time and the player options in a public video's link and code", async () => {
    installFakeApi();
    const video = videoDetail({ visibility: "public", playbackPolicy: "public" });
    const { user } = await renderInApp(
      <ShareDialog video={video} access="public" currentTime={320} open onOpenChange={vi.fn()} />,
    );
    const dialog = within(screen.getByRole("dialog"));

    await user.click(dialog.getByRole("checkbox", { name: "Start at 5:20" }));
    await user.click(dialog.getByRole("checkbox", { name: "Autoplay" }));
    expect(dialog.getByLabelText("Link")).toHaveValue("http://localhost:4000/v/pb_weekly?t=320");
    expect(screen.getByRole("dialog")).toHaveTextContent(/autoplay=1&amp;muted=1&amp;t=320/);

    await user.click(dialog.getByRole("radio", { name: "React" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/startTime=\{320\}/);
  });
});
