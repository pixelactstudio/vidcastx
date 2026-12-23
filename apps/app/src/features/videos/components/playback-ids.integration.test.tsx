// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { PlaybackIdItem } from "#app/features/videos/types";
import type { FakeApi } from "#app/test/fake-api";
import { PlaybackIds } from "#app/features/videos/components/playback-ids";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const IDS_PATH = "/api/v1/videos/:id/playback-ids";

const DEFAULT_ID: PlaybackIdItem = {
  id: "pb_weekly",
  policy: "signed",
  label: null,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  default: true,
};

/** A fake API whose playback IDs change as IDs are added and revoked, like the real one. */
function fakeIdServer(initial: PlaybackIdItem[]): FakeApi {
  const ids = [...initial];
  return installFakeApi()
    .on("GET", IDS_PATH, () => reply({ playbackIds: ids }))
    .on("POST", IDS_PATH, ({ body }) => {
      const policy =
        typeof body === "object" && body !== null && "policy" in body && body.policy === "public" ? "public" : "signed";
      const created: PlaybackIdItem = {
        id: `pb_extra${String(ids.length)}`,
        policy,
        label: null,
        createdAt: new Date(),
        default: false,
      };
      ids.push(created);
      return reply(created);
    })
    .on("DELETE", `${IDS_PATH}/:playbackId`, (_request, { playbackId }) => {
      const index = ids.findIndex((item) => item.id === playbackId);
      if (index === -1) return failure(404, "Playback ID not found");
      ids.splice(index, 1);
      return reply({ status: "revoked", playbackId });
    });
}

describe("Playback IDs", () => {
  test("lists the default ID with its policy", async () => {
    fakeIdServer([
      DEFAULT_ID,
      { id: "pb_site", policy: "public", label: "Site", createdAt: new Date(), default: false },
    ]);
    await renderInApp(<PlaybackIds videoId="vid_weekly" canManage />);

    const table = within(await screen.findByRole("table", { name: "Playback IDs" }));
    const [, first, second] = table.getAllByRole("row");
    expect(first).toHaveTextContent(/pb_weekly.*Default.*Signed/);
    expect(second).toHaveTextContent(/pb_site.*Site.*Public/);
  });

  test("adds a public ID to a private video", async () => {
    const api = fakeIdServer([DEFAULT_ID]);
    const { user } = await renderInApp(<PlaybackIds videoId="vid_weekly" canManage />);
    await screen.findByRole("table", { name: "Playback IDs" });

    await user.click(screen.getByRole("button", { name: "Add playback ID" }));
    await user.type(await screen.findByLabelText("Label (optional)"), " Press kit ");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add playback ID" }));

    const table = screen.getByRole("table", { name: "Playback IDs" });
    expect(await within(table).findByText("pb_extra1")).toBeVisible();
    expect(api.requestsTo("POST", IDS_PATH).map((request) => request.body)).toEqual([
      { policy: "public", label: "Press kit" },
    ]);
  });

  test("revokes an extra ID after confirmation", async () => {
    const api = fakeIdServer([
      DEFAULT_ID,
      { id: "pb_site", policy: "public", label: "Site", createdAt: new Date(), default: false },
    ]);
    const { user } = await renderInApp(<PlaybackIds videoId="vid_weekly" canManage />);

    const table = await screen.findByRole("table", { name: "Playback IDs" });
    await user.click(within(table).getByRole("button", { name: "Revoke pb_site" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this playback ID?" });
    await user.click(within(confirm).getByRole("button", { name: "Revoke ID" }));

    await waitFor(() => {
      expect(screen.queryByText("pb_site")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("DELETE", `${IDS_PATH}/:playbackId`).map((request) => request.path)).toEqual([
      "/api/v1/videos/vid_weekly/playback-ids/pb_site",
    ]);
  });

  test("lets members see and copy the IDs but not change them", async () => {
    fakeIdServer([
      DEFAULT_ID,
      { id: "pb_site", policy: "public", label: "Site", createdAt: new Date(), default: false },
    ]);
    await renderInApp(<PlaybackIds videoId="vid_weekly" canManage={false} />);

    const table = within(await screen.findByRole("table", { name: "Playback IDs" }));
    expect(table.getByRole("button", { name: "Copy pb_site" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add playback ID" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke pb_site" })).not.toBeInTheDocument();
  });
});
