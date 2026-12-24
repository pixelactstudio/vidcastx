// @vitest-environment jsdom
import type { VidcastxPlayerProps } from "@vidcastx/player/react";
import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { PlaybackInfo, ViewerPage } from "#app/features/watch/api/playback.functions";
import { EmbedPage } from "#app/features/watch/components/embed-page";
import { installFakeApi } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

// The player's settings menu as plain buttons: what the embed put into it.
vi.mock("@vidcastx/player/react", () => ({
  VidcastxPlayer: ({ menuLinks = [], menuAction, onMenuAction, onPlay, onTimeUpdate }: VidcastxPlayerProps) => (
    <div>
      <button
        type="button"
        onClick={() => {
          onPlay?.();
          onTimeUpdate?.(83.4, 768);
        }}
      >
        Play to 1:23
      </button>
      {/* A menu that was opened a minute ago and still shows its row. */}
      <button type="button" onClick={() => onMenuAction?.("Copy link at 0:23")}>
        Older row
      </button>
      {[...menuLinks, ...(menuAction ? [menuAction] : [])].map((label) => (
        <button
          key={label}
          type="button"
          onClick={() => {
            onMenuAction?.(label);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  ),
}));

const playback: PlaybackInfo = {
  playbackId: "pb_talk",
  title: "Why we self-host",
  description: null,
  status: "ready",
  duration: 768,
  resolution: "1920x1080",
  aspectRatio: "16:9",
  posterUrl: null,
  previewUrl: null,
  playbackUrl: "http://localhost:4001/api/v1/playback/pb_talk/master.m3u8",
  storyboardUrl: null,
  createdAt: new Date("2026-12-12T00:00:00Z"),
  captions: [],
  hasVideo: true,
  downloads: [],
  live: false,
  liveStatus: null,
  liveLatency: null,
  dvrWindowSeconds: null,
  startedAt: null,
  lastSessionEndedAt: null,
  recordingPlaybackId: null,
  recordingToken: null,
  webrtcUrl: null,
};

async function renderEmbed(token?: string) {
  installFakeApi();
  const page: ViewerPage = { playbackId: "pb_talk", load: { ok: true, playback }, settings: null, token };
  return renderInApp(<EmbedPage page={page} startAt={undefined} onUnlock={vi.fn()} />);
}

describe("EmbedPage", () => {
  test("copies the watch link from the settings menu", async () => {
    const { user } = await renderEmbed();
    const write = vi.spyOn(navigator.clipboard, "writeText");

    await user.click(screen.getByRole("button", { name: "Copy link" }));

    expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/v\/pb_talk$/));
  });

  test("copies the link at the time its row says", async () => {
    const { user } = await renderEmbed();
    const write = vi.spyOn(navigator.clipboard, "writeText");

    await user.click(screen.getByRole("button", { name: "Play to 1:23" }));
    await user.click(screen.getByRole("button", { name: "Copy link at 1:23" }));
    expect(write).toHaveBeenLastCalledWith(expect.stringMatching(/\/v\/pb_talk\?t=83$/));

    await user.click(screen.getByRole("button", { name: "Older row" }));
    expect(write).toHaveBeenLastCalledWith(expect.stringMatching(/\/v\/pb_talk\?t=23$/));
  });

  test("opens the report form from the settings menu", async () => {
    const { user } = await renderEmbed();

    await user.click(screen.getByRole("button", { name: "Report this video" }));

    expect(await screen.findByRole("dialog", { name: "Report this video" })).toBeVisible();
  });
});
