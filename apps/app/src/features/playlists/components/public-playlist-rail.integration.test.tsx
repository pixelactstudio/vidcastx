// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { PublicPlaylist } from "#app/features/playlists/api/public-playlist.functions";
import { PublicPlaylistPage } from "#app/features/playlists/components/public-playlist-page";
import { failure, installFakeApi } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

vi.mock("@vidcastx/player/react", () => ({ VidcastxPlayer: () => <div /> }));

const playlist: PublicPlaylist = {
  playbackId: "plb_course",
  title: "Onboarding course",
  description: null,
  branding: { name: "Acme", logoUrl: null, accentColor: null, playerColor: null },
  videos: [
    { playbackId: "pb_one", title: "Welcome", description: null, duration: 65, aspectRatio: "16:9", posterUrl: null },
    { playbackId: "pb_two", title: "Uploads", description: null, duration: 120, aspectRatio: "16:9", posterUrl: null },
  ],
};

async function renderPlaylist() {
  installFakeApi().on("GET", "/api/v1/playback/pb_one", failure(404, "Playback not found"));
  return renderInApp(<PublicPlaylistPage load={{ ok: true, playlist }} />);
}

afterEach(() => {
  localStorage.clear();
});

describe("public playlist rail", () => {
  test("marks a video this browser played to the end as watched", async () => {
    localStorage.setItem("vidcastx:resume:pb_two", "119");
    await renderPlaylist();

    expect(await screen.findByRole("button", { name: /Uploads.*Watched/ })).toBeVisible();
  });

  test("opens the list of an embed from its count, and plays the video picked there", async () => {
    installFakeApi();
    const { user } = await renderInApp(<PublicPlaylistPage load={{ ok: true, playlist }} embed />);

    await user.click(await screen.findByRole("button", { name: "1 of 2" }));
    await user.click(await screen.findByRole("button", { name: /Uploads/ }));

    expect(await screen.findByRole("button", { name: "2 of 2" })).toBeVisible();
    expect(screen.queryByRole("list", { name: "Videos in this playlist" })).not.toBeInTheDocument();
  });

  test("remembers that autoplay was turned off", async () => {
    const { user } = await renderPlaylist();

    await user.click(await screen.findByRole("switch", { name: "Autoplay" }));

    expect(localStorage.getItem("vidcastx:playlist:autoplay")).toBe("0");
  });
});
