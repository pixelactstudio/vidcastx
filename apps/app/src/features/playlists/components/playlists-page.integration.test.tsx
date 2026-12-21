// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { PlaylistsPage } from "#app/features/playlists/components/playlists-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const PLAYLISTS = "/api/v1/playlists";

function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: "pls_course",
    title: "Onboarding course",
    description: null,
    visibility: "public",
    playbackId: "plb_course",
    createdBy: "usr_1",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    videoCount: 3,
    duration: 2760,
    thumbnailUrl: null,
    ...overrides,
  };
}

describe("Playlists page", () => {
  test("lists each playlist with its video count and visibility", async () => {
    installFakeApi().on("GET", PLAYLISTS, reply({ playlists: [summary()] }));
    await renderInApp(<PlaylistsPage />, { paths: ["/playlists/$playlistId"] });

    const list = within(await screen.findByRole("list", { name: "Playlists" }));
    expect(list.getByText("3 videos")).toBeInTheDocument();
    expect(list.getByText(/46 min/)).toBeInTheDocument();
    expect(list.getByText("Public")).toBeInTheDocument();
    expect(list.getByRole("link", { name: "Onboarding course" })).toHaveAttribute("href", "/playlists/pls_course");
  });

  test("creates a playlist and opens it", async () => {
    const api = installFakeApi()
      .on("GET", PLAYLISTS, reply({ playlists: [] }))
      .on(
        "POST",
        PLAYLISTS,
        reply({ ...summary({ id: "pls_new", title: "Release notes", visibility: "private" }), videos: [] }),
      );
    const { user, router } = await renderInApp(<PlaylistsPage />, { paths: ["/playlists/$playlistId"] });

    await screen.findByText("No playlists yet");
    await user.click(screen.getByRole("button", { name: "Create playlist" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Title"), "Release notes");
    await user.click(dialog.getByRole("button", { name: "Create playlist" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/playlists/pls_new");
    });
    expect(api.requestsTo("POST", PLAYLISTS).map((request) => request.body)).toEqual([
      { title: "Release notes", description: null, visibility: "private" },
    ]);
  });
});
