// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { StaticRendition } from "#app/features/videos/types";
import { MediaCard } from "#app/features/videos/components/media-card";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const VIDEO = "/api/v1/videos/vid_weekly";
const DOWNLOAD = "https://api.example.test/api/v1/playback/pb_weekly/download/highest.mp4";

function rendition(overrides: Partial<StaticRendition>): StaticRendition {
  return {
    name: "highest.mp4",
    status: "ready",
    byteSize: 2_048_000,
    width: 1920,
    height: 1080,
    url: DOWNLOAD,
    ...overrides,
  };
}

describe("Media card", () => {
  test("lists the downloads with a link for the ready ones", async () => {
    installFakeApi();
    const video = videoDetail({
      playbackPolicy: "public",
      codecs: ["hevc"],
      staticRenditions: [
        rendition({ name: "audio.m4a", status: "preparing", byteSize: null, width: null, height: null, url: null }),
        rendition({}),
      ],
    });
    await renderInApp(<MediaCard video={video} canManage={false} />);

    const downloads = within(screen.getByRole("list", { name: "Downloads" }));
    const [audio, mp4] = downloads.getAllByRole("listitem");
    expect(audio).toHaveTextContent(/Audio \(M4A\).*Preparing/);
    expect(mp4).toHaveTextContent(/Video \(MP4\).*1920×1080/);
    expect(downloads.getByRole("link", { name: "Download highest.mp4" })).toHaveAttribute("href", DOWNLOAD);
    expect(within(screen.getByRole("list", { name: "Encoding" })).getByText("HEVC")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save media settings" })).not.toBeInTheDocument();
  });

  test("adds a playback token to a signed video's download links", async () => {
    installFakeApi().on(
      "POST",
      `${VIDEO}/playback-token`,
      reply({ token: "tok_abc", expiresAt: "2026-12-11T12:00:00.000Z" }),
    );
    await renderInApp(<MediaCard video={videoDetail({ staticRenditions: [rendition({})] })} canManage={false} />);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Download highest.mp4" })).toHaveAttribute(
        "href",
        `${DOWNLOAD}?token=tok_abc`,
      );
    });
  });

  test("turns on downloads at 4K with a poster time", async () => {
    const api = installFakeApi().on("PATCH", VIDEO, reply(videoDetail()));
    const { user } = await renderInApp(<MediaCard video={videoDetail()} canManage />);

    expect(screen.getByText("No downloads.")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Downloads"), "capped-1080p");
    await user.selectOptions(screen.getByLabelText("Highest resolution"), "2160");
    await user.type(screen.getByLabelText("Poster time (seconds)"), "12.5");
    await user.click(screen.getByRole("button", { name: "Save media settings" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", VIDEO).map((request) => request.body)).toEqual([
        { mp4Support: "capped-1080p", maxResolution: 2160, posterTime: 12.5 },
      ]);
    });
  });

  test("sends null to follow the defaults again, and refuses a poster time that is not a number", async () => {
    const api = installFakeApi().on("PATCH", VIDEO, reply(videoDetail()));
    const { user } = await renderInApp(
      <MediaCard video={videoDetail({ mp4Support: "audio-only", maxResolution: 720, posterTime: 3 })} canManage />,
    );

    expect(screen.getByLabelText("Downloads")).toHaveValue("audio-only");
    expect(screen.getByLabelText("Highest resolution")).toHaveValue("720");
    await user.clear(screen.getByLabelText("Poster time (seconds)"));
    await user.type(screen.getByLabelText("Poster time (seconds)"), "soon");
    await user.click(screen.getByRole("button", { name: "Save media settings" }));
    expect(await screen.findByText("Enter seconds, such as 12 or 12.5, or leave it empty")).toBeVisible();

    await user.clear(screen.getByLabelText("Poster time (seconds)"));
    await user.selectOptions(screen.getByLabelText("Downloads"), "");
    await user.selectOptions(screen.getByLabelText("Highest resolution"), "");
    await user.click(screen.getByRole("button", { name: "Save media settings" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", VIDEO).map((request) => request.body)).toEqual([
        { mp4Support: null, maxResolution: null, posterTime: null },
      ]);
    });
  });

  test("marks an audio-only, encrypted video", async () => {
    installFakeApi();
    await renderInApp(<MediaCard video={videoDetail({ hasVideo: false, encrypted: true })} canManage={false} />);

    const encoding = within(screen.getByRole("list", { name: "Encoding" }));
    expect(encoding.getByText("Audio only")).toBeVisible();
    expect(encoding.getByText("AES-128 encrypted")).toBeVisible();
  });
});
