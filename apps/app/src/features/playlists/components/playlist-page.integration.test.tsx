// @vitest-environment jsdom
import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { PlaylistPage } from "#app/features/playlists/components/playlist-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";
import { screenIs } from "#app/test/screen";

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
  test("moves one video and leaves the rest to the API", async () => {
    // Somebody else added a third video since the page loaded.
    const added = item("vid_c", "Sharing", 2);
    const moved = detail([{ ...VIDEO_B, position: 0 }, { ...VIDEO_A, position: 1 }, added]);
    const server = { playlist: detail([VIDEO_A, VIDEO_B]) };
    const api = installFakeApi()
      .on("GET", DETAIL, () => reply(server.playlist))
      .on("PATCH", `${VIDEOS}/:videoId`, () => {
        server.playlist = moved;
        return reply(moved);
      });
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Actions for Welcome" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move down" }));

    expect(await screen.findByText("Sharing")).toBeVisible();
    expect(api.requestsTo("PATCH", `${VIDEOS}/:videoId`)).toMatchObject([
      { path: `${VIDEOS}/vid_a`, body: { position: 1 } },
    ]);
    // A private video stays in the playlist, flagged: the public page skips it.
    expect(screen.getByText("Not public")).toBeInTheDocument();
  });

  test("removes a video", async () => {
    const api = installFakeApi()
      .on("GET", DETAIL, reply(detail([VIDEO_A, VIDEO_B])))
      .on("DELETE", `${VIDEOS}/:videoId`, reply(detail([VIDEO_A])));
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Actions for Your first upload" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove from the playlist" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", `${VIDEOS}/:videoId`).map((request) => request.path)).toEqual([
        `${VIDEOS}/vid_b`,
      ]);
    });
  });

  test("keeps half-typed details when the videos change", async () => {
    const server = { playlist: detail([VIDEO_A, VIDEO_B]) };
    installFakeApi()
      .on("GET", DETAIL, () => reply(server.playlist))
      .on("DELETE", `${VIDEOS}/:videoId`, () => {
        server.playlist = { ...detail([VIDEO_A]), updatedAt: "2026-12-03T00:00:00.000Z" };
        return reply(server.playlist);
      });
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    await user.type(await screen.findByLabelText("Description, optional"), "The first");
    await user.click(screen.getByRole("button", { name: "Actions for Your first upload" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove from the playlist" }));
    await waitFor(() => {
      expect(screen.queryByText("Your first upload")).not.toBeInTheDocument();
    });

    expect(screen.getByLabelText("Description, optional")).toHaveValue("The first");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  test("has nothing more to save once the details are saved", async () => {
    const server = { playlist: detail([VIDEO_A]) };
    const api = installFakeApi()
      .on("GET", DETAIL, () => reply(server.playlist))
      .on("PATCH", DETAIL, () => {
        server.playlist = { ...detail([VIDEO_A]), title: "Start here", updatedAt: "2026-12-03T00:00:00.000Z" };
        return reply(server.playlist);
      });
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    const title = await screen.findByLabelText("Title");
    await user.clear(title);
    await user.type(title, " Start here ");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });
    expect(title).toHaveValue("Start here");
    expect(api.requestsTo("PATCH", DETAIL)).toHaveLength(1);
  });

  test("has the details once: in the dialog while it is open", async () => {
    installFakeApi().on("GET", DETAIL, reply(detail([VIDEO_A])));
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Details" }));

    const dialog = within(await screen.findByRole("dialog", { name: "Details" }));
    expect(document.querySelectorAll("#title")).toHaveLength(1);
    expect(dialog.getByLabelText("Title")).toHaveValue("Onboarding course");
  });

  test("on a phone, deletes from the details", async () => {
    screenIs(true);
    installFakeApi().on("GET", DETAIL, reply(detail([VIDEO_A])));
    const { user } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });

    await screen.findByRole("button", { name: "Details" });
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Details" }));

    const dialog = within(await screen.findByRole("dialog", { name: "Details" }));
    expect(dialog.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    screenIs(false);
  });

  test("stays on screen when a refresh fails, and goes when the playlist is gone", async () => {
    const api = installFakeApi().on("GET", DETAIL, reply(detail([VIDEO_A])));
    const { queryClient } = await renderInApp(<PlaylistPage playlistId="pls_course" />, { paths: PATHS });
    expect(await screen.findByText("Welcome")).toBeVisible();

    api.on("GET", DETAIL, failure(503, "Try later"));
    await act(() => queryClient.refetchQueries());
    expect(screen.getByText("Welcome")).toBeVisible();

    api.on("GET", DETAIL, failure(404, "Playlist not found"));
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByRole("heading", { name: "Playlist not found" })).toBeVisible();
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
