// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import type { PublicPlaylist } from "#app/features/playlists/api/public-playlist.functions";
import { PublicPlaylistPage } from "#app/features/playlists/components/public-playlist-page";

const playlist: PublicPlaylist = {
  playbackId: "plb_course",
  title: "Onboarding course",
  description: "Start here",
  videos: [
    { playbackId: "pb_one", title: "Welcome", description: null, duration: 65, aspectRatio: "16:9", posterUrl: null },
    {
      playbackId: "pb_two",
      title: "Your first upload",
      description: "Step by step",
      duration: 120,
      aspectRatio: "16:9",
      posterUrl: null,
    },
    { playbackId: "pb_three", title: "Sharing", description: null, duration: null, aspectRatio: null, posterUrl: null },
  ],
};

// MKT-25: the public page plays the videos in turn, with an up-next rail.
describe("PublicPlaylistPage", () => {
  test("plays the first video and lists the rest as up next", () => {
    const html = renderToStaticMarkup(<PublicPlaylistPage load={{ ok: true, playlist }} />);
    expect(html).toContain("Onboarding course");
    expect(html).toContain('playback-id="pb_one"');
    expect(html).toContain("Now playing");
    expect(html).toContain("Up next");
    expect(html).toContain("Your first upload");
  });

  test("starts at the position the link asks for", () => {
    const html = renderToStaticMarkup(<PublicPlaylistPage load={{ ok: true, playlist }} start={1} />);
    expect(html).toContain('playback-id="pb_two"');
    expect(html).toContain("Step by step");
  });

  test("falls back to the first video for a position past the end", () => {
    const html = renderToStaticMarkup(<PublicPlaylistPage load={{ ok: true, playlist }} start={9} embed />);
    expect(html).toContain('playback-id="pb_one"');
  });

  test("says so when the playlist is missing or has nothing to play", () => {
    expect(renderToStaticMarkup(<PublicPlaylistPage load={{ ok: false }} />)).toContain("Playlist not found");
    expect(
      renderToStaticMarkup(<PublicPlaylistPage load={{ ok: true, playlist: { ...playlist, videos: [] } }} />),
    ).toContain("no videos to play yet");
  });
});
