// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { PlaylistPage } from "#app/features/playlists/components/playlist-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const DETAIL = "/api/v1/playlists/pls_course";
const VIDEOS = "/api/v1/playlists/pls_course/videos";
const PATHS = ["/playlists", "/videos/$videoId"];

function item(id: string, title: string, position: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title,
    status: "ready",
    visibility: "public",
    duration: 60,
    playbackId: `pb_${id}`,
    position,
    thumbnailUrl: null,
    trashed: false,
    skipped: null,
    ...overrides,
  };
}

function detail(videos: ReturnType<typeof item>[], visibility = "public") {
  return {
    id: "pls_course",
    title: "Onboarding course",
    description: null,
    visibility,
    playbackId: "plb_course",
    createdBy: "usr_1",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    videoCount: videos.length,
    videos,
  };
}

const VIDEO_A = item("vid_a", "Welcome", 0);
const VIDEO_B = item("vid_b", "Your first upload", 1, { visibility: "private", skipped: "private" });

describe("Playlist page", () => {
  test("moves a video down and saves the new order", async () => {
    const api = installFakeApi()
      .on("GET", DETAIL, reply(detail([VIDEO_A, VIDEO_B])))
      .on(
        "PUT",
        VIDEOS,
        reply(
          detail([
            { ...VIDEO_B, position: 0 },
            { ...VIDEO_A, position: 1 },
          ]),
        ),
      );
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Actions for Welcome" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move down" }));

    await waitFor(() => {
      expect(api.requestsTo("PUT", VIDEOS).map((request) => request.body)).toEqual([{ videoIds: ["vid_b", "vid_a"] }]);
    });
    // A private video stays in the playlist, flagged: the public page skips it.
    expect(screen.getByText("Not public")).toBeInTheDocument();
  });

  test("removes a video", async () => {
    const api = installFakeApi()
      .on("GET", DETAIL, reply(detail([VIDEO_A, VIDEO_B])))
      .on("PUT", VIDEOS, reply(detail([VIDEO_A])));
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Actions for Your first upload" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove from the playlist" }));

    await waitFor(() => {
      expect(api.requestsTo("PUT", VIDEOS).map((request) => request.body)).toEqual([{ videoIds: ["vid_a"] }]);
    });
  });

  test("gives a viewer the order and the links, and nothing to change", async () => {
    installFakeApi().on("GET", DETAIL, reply(detail([VIDEO_A, VIDEO_B])));
    await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS, role: "viewer" });

    expect(await screen.findByText("They play in this order.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for Welcome" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add videos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Link")).toBeInTheDocument();
  });

  test("shows the link and embed of a public playlist only", async () => {
    installFakeApi().on("GET", DETAIL, reply(detail([VIDEO_A])));
    await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    const link = await screen.findByLabelText("Link");
    expect(screen.getByDisplayValue(/^https?:\/\/[^/]+\/p\/plb_course$/)).toBe(link);
    expect(screen.getByDisplayValue(/\/embed\/p\/plb_course/)).toBe(screen.getByLabelText("Embed"));
  });

  test("adds the videos picked in the dialog to the end", async () => {
    const api = installFakeApi()
      .on("GET", DETAIL, reply(detail([VIDEO_A])))
      .on(
        "GET",
        "/api/v1/videos",
        reply({
          page: 1,
          limit: 100,
          total: 2,
          nextCursor: null,
          videos: [
            { id: "vid_a", title: "Welcome", duration: 60, thumbnailUrl: null },
            { id: "vid_c", title: "Sharing", duration: 30, thumbnailUrl: null },
          ],
        }),
      )
      .on("PUT", VIDEOS, reply(detail([VIDEO_A, item("vid_c", "Sharing", 1)])));
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Add videos" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("In playlist")).toBeInTheDocument();
    await user.click(dialog.getByRole("checkbox", { name: "Add Sharing" }));
    await user.click(dialog.getByRole("button", { name: "Add 1 video" }));

    await waitFor(() => {
      expect(api.requestsTo("PUT", VIDEOS).map((request) => request.body)).toEqual([{ videoIds: ["vid_a", "vid_c"] }]);
    });
    expect(api.requestsTo("GET", "/api/v1/videos")[0]?.query.get("status")).toBe("ready");
  });
});
