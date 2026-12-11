// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { ShareLink } from "#app/features/videos/types";
import type { FakeApi } from "#app/test/fake-api";
import { ProcessingCard } from "#app/features/videos/components/processing-card";
import { ShareCard } from "#app/features/videos/components/share-card";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const LINKS_PATH = "/api/v1/videos/:id/share-links";

/** Which state the timeline put a step in. */
function state(step: HTMLElement) {
  return ["complete", "current", "upcoming"].find((name) => step.hasAttribute(`data-${name}`));
}

function shareLink(overrides: Partial<ShareLink> = {}): ShareLink {
  return {
    id: "shl_acme",
    playbackId: "pb_weekly",
    label: "Acme review",
    expiresAt: new Date("2026-12-17T10:00:00Z"),
    revokedAt: null,
    createdAt: new Date("2026-12-10T10:00:00Z"),
    createdBy: { name: "Ada Admin", email: "ada@example.com" },
    ...overrides,
  };
}

/** A fake API whose share links change as links are created and revoked, like the real one. */
function fakeLinkServer(initial: ShareLink[]): FakeApi {
  const links = [...initial];
  return installFakeApi()
    .on("GET", LINKS_PATH, () => reply({ shareLinks: links }))
    .on("POST", LINKS_PATH, ({ body }) => {
      const label = typeof body === "object" && body !== null && "label" in body ? String(body.label) : null;
      const created = shareLink({ id: `shl_${String(links.length + 1)}`, label });
      links.unshift(created);
      return reply({ ...created, token: "eyJ.signed.token" });
    })
    .on("DELETE", LINKS_PATH, () => {
      let revoked = 0;
      for (const [index, link] of links.entries()) {
        if (link.revokedAt !== null) continue;
        links[index] = { ...link, revokedAt: new Date("2026-12-11T10:00:00Z") };
        revoked += 1;
      }
      return reply({ status: "revoked", revoked });
    })
    .on("DELETE", `${LINKS_PATH}/:linkId`, (_request, { linkId }) => {
      const index = links.findIndex((link) => link.id === linkId);
      const link = links[index];
      if (!link) return failure(404, "Share link not found");
      links[index] = { ...link, revokedAt: new Date("2026-12-11T10:00:00Z") };
      return reply({ status: "revoked", revoked: 1 });
    });
}

describe("Share card", () => {
  test("creates a labelled signed link for a private video, with the chosen lifetime", async () => {
    const api = fakeLinkServer([]);
    const { user } = await renderInApp(<ShareCard video={videoDetail()} />);

    expect(screen.queryByLabelText("Public link")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Label (optional)"), " Acme review ");
    await user.selectOptions(screen.getByLabelText("Expires after"), "7 days");
    await user.click(screen.getByRole("button", { name: "Create signed link" }));

    expect(await screen.findByLabelText("Signed watch link")).toHaveValue(
      "http://localhost:4000/v/pb_weekly?token=eyJ.signed.token",
    );
    expect(screen.getByLabelText("Signed embed URL")).toHaveValue(
      "http://localhost:4000/embed/pb_weekly?token=eyJ.signed.token",
    );
    expect(screen.getByText(/^Works until Dec 17, 2026/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Create another" })).toBeVisible();
    expect(api.requestsTo("POST", LINKS_PATH).map((request) => [request.path, request.body])).toEqual([
      ["/api/v1/videos/vid_weekly/share-links", { ttlSeconds: 604_800, label: "Acme review" }],
    ]);
    const list = within(await screen.findByRole("region", { name: "Share links" }));
    expect(list.getByText("Acme review")).toBeVisible();
  });

  test("lists the links handed out, and revokes one", async () => {
    const api = fakeLinkServer([
      shareLink(),
      shareLink({ id: "shl_old", label: null, createdBy: null, revokedAt: new Date("2026-12-09T10:00:00Z") }),
    ]);
    const { user } = await renderInApp(<ShareCard video={videoDetail()} />);

    const list = within(await screen.findByRole("region", { name: "Share links" }));
    expect(list.getByText("Acme review")).toBeVisible();
    expect(list.getByText(/Ada Admin/)).toBeVisible();
    expect(list.getByText("Revoked")).toBeVisible();
    // One active link: nothing to revoke all at once.
    expect(list.queryByRole("button", { name: "Revoke all" })).not.toBeInTheDocument();

    await user.click(list.getByRole("button", { name: "Revoke Acme review" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this link?" });
    await user.click(within(confirm).getByRole("button", { name: "Revoke link" }));

    await waitFor(() => {
      expect(list.getAllByText("Revoked")).toHaveLength(2);
    });
    expect(api.requestsTo("DELETE", `${LINKS_PATH}/:linkId`).map((request) => request.path)).toEqual([
      "/api/v1/videos/vid_weekly/share-links/shl_acme",
    ]);
  });

  test("revokes every link at once", async () => {
    const api = fakeLinkServer([shareLink(), shareLink({ id: "shl_b", label: "Board" })]);
    const { user } = await renderInApp(<ShareCard video={videoDetail()} />);

    const list = within(await screen.findByRole("region", { name: "Share links" }));
    await user.click(list.getByRole("button", { name: "Revoke all" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke every link?" });
    expect(within(confirm).getByText(/The 2 links of this video stop working/)).toBeVisible();
    await user.click(within(confirm).getByRole("button", { name: "Revoke all" }));

    await waitFor(() => {
      expect(list.getAllByText("Revoked")).toHaveLength(2);
    });
    expect(api.requestsTo("DELETE", LINKS_PATH)).toHaveLength(1);
  });

  test("offers no signed link until the video is ready", async () => {
    installFakeApi();
    await renderInApp(<ShareCard video={videoDetail({ status: "processing" })} />);

    expect(screen.getByLabelText("Playback ID")).toHaveValue("pb_weekly");
    expect(screen.queryByRole("button", { name: "Create signed link" })).not.toBeInTheDocument();
  });

  test("shows the public link of a public video and no signed link", async () => {
    installFakeApi();
    await renderInApp(<ShareCard video={videoDetail({ visibility: "public", playbackPolicy: "public" })} />);

    expect(screen.getByLabelText("Public link")).toHaveValue("http://localhost:4000/v/pb_weekly");
    expect(screen.queryByRole("button", { name: "Create signed link" })).not.toBeInTheDocument();
  });
});

describe("Processing card", () => {
  test("marks the steps done, the current one, and those still to come", async () => {
    installFakeApi();
    await renderInApp(
      <ProcessingCard videoId="vid_1" status="processing" failureReason={null} progress={null} canRetry />,
    );

    const steps = within(screen.getByRole("list", { name: "Processing steps" })).getAllByRole("listitem");
    expect(steps.map((step) => state(step))).toEqual(["complete", "complete", "current", "upcoming"]);
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringContaining("Upload"),
      expect.stringContaining("Queue"),
      expect.stringContaining("Transcod"),
      expect.stringContaining("Ready"),
    ]);
  });

  test("puts the failure reason on the step that failed", async () => {
    installFakeApi();
    await renderInApp(
      <ProcessingCard
        videoId="vid_1"
        status="failed"
        failureReason="The file has no video stream."
        progress={null}
        canRetry={false}
      />,
    );

    expect(screen.getByText("Processing failed")).toBeVisible();
    expect(screen.getByText("The file has no video stream.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  test("retries a failed video from its kept source (TX-06)", async () => {
    const api = installFakeApi().on("POST", "/api/v1/videos/:id/retry", reply({ status: "queued", videoId: "vid_1" }));
    const { user } = await renderInApp(
      <ProcessingCard videoId="vid_1" status="failed" failureReason="Processing timed out" progress={null} canRetry />,
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await vi.waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/videos/:id/retry")).toHaveLength(1);
    });
  });

  test("shows how far the transcode is (TX-19)", async () => {
    installFakeApi();
    await renderInApp(
      <ProcessingCard videoId="vid_1" status="processing" failureReason={null} progress={42} canRetry />,
    );

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "42");
  });

  test("offers no retry while the video is still processing", async () => {
    installFakeApi();
    await renderInApp(
      <ProcessingCard videoId="vid_1" status="processing" failureReason={null} progress={null} canRetry />,
    );

    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });
});
