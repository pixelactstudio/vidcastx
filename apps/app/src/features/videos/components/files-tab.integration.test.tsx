// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { StaticRendition } from "#app/features/videos/types";
import { Downloads } from "#app/features/videos/components/downloads";
import { FileSettings } from "#app/features/videos/components/file-settings";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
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

/**
 * The organization's own choices, which the selects name beside "Default". The video is signed and has no
 * frames on its timeline yet, so the settings also ask for a token and the storyboard.
 */
function fakeOrganization() {
  return installFakeApi()
    .on(
      "GET",
      "/api/v1/organization/settings",
      reply({ defaultMp4Support: "capped-1080p", maxResolution: 2160, encodingPreset: null }),
    )
    .on("POST", `${VIDEO}/playback-token`, reply({ token: "tok_abc", expiresAt: "2026-12-11T12:00:00.000Z" }))
    .on("GET", "/api/v1/playback/:playbackId/storyboard.vtt", failure(404, "No storyboard"));
}

function downloadsTable() {
  return within(screen.getByRole("table", { name: "Downloads" }));
}

describe("Downloads", () => {
  test("lists the files with a link for the ready ones, and says why one is missing", async () => {
    installFakeApi();
    const video = videoDetail({
      playbackPolicy: "public",
      staticRenditions: [
        rendition({ name: "audio.m4a", status: "skipped", byteSize: null, width: null, height: null, url: null }),
        rendition({}),
      ],
    });
    await renderInApp(<Downloads video={video} canManage />);

    const [, audio, mp4] = downloadsTable().getAllByRole("row");
    expect(audio).toHaveTextContent(/Audio \(M4A\).*The film has no sound.*Skipped/);
    expect(mp4).toHaveTextContent(/Video \(MP4\).*highest\.mp4 · 1920×1080/);
    expect(downloadsTable().getByRole("link", { name: "Download highest.mp4" })).toHaveAttribute("href", DOWNLOAD);
  });

  test("adds a playback token to a signed video's download links", async () => {
    installFakeApi().on(
      "POST",
      `${VIDEO}/playback-token`,
      reply({ token: "tok_abc", expiresAt: "2026-12-11T12:00:00.000Z" }),
    );
    await renderInApp(<Downloads video={videoDetail({ staticRenditions: [rendition({})] })} canManage />);

    await waitFor(() => {
      expect(downloadsTable().getByRole("link", { name: "Download highest.mp4" })).toHaveAttribute(
        "href",
        `${DOWNLOAD}?token=tok_abc`,
      );
    });
  });

  test("points an owner at the settings when there are none", async () => {
    installFakeApi();
    await renderInApp(<Downloads video={videoDetail()} canManage />);

    expect(screen.getByText("None. Choose under Settings which files to offer.")).toBeVisible();
  });
});

describe("File settings", () => {
  test("names the organization's choice beside Default and sends only what changed", async () => {
    const api = fakeOrganization().on("PATCH", VIDEO, reply(videoDetail()));
    const { user } = await renderInApp(<FileSettings video={videoDetail()} canManage />);

    expect(await screen.findByRole("option", { name: "Default (MP4 and M4A)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Default (2160p)" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Files to download"), "audio-only");
    await user.selectOptions(screen.getByLabelText("Highest resolution"), "1080");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", VIDEO).map((request) => request.body)).toEqual([
        { mp4Support: "audio-only", maxResolution: 1080 },
      ]);
    });
  });

  test("sends null to follow the default again", async () => {
    const api = fakeOrganization().on("PATCH", VIDEO, reply(videoDetail()));
    const { user } = await renderInApp(<FileSettings video={videoDetail({ encodingPreset: "economy" })} canManage />);

    await user.selectOptions(screen.getByLabelText("Encoding"), "");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", VIDEO).map((request) => request.body)).toEqual([{ encodingPreset: null }]);
    });
  });

  test("saves the time the poster is taken at, and refuses words", async () => {
    const api = fakeOrganization().on("PATCH", VIDEO, reply(videoDetail()));
    const { user } = await renderInApp(<FileSettings video={videoDetail()} canManage />);

    await user.type(screen.getByLabelText("Poster"), "twelve");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter a time, such as 0:12, or leave it empty")).toBeVisible();
    expect(api.requestsTo("PATCH", VIDEO)).toHaveLength(0);

    await user.clear(screen.getByLabelText("Poster"));
    await user.type(screen.getByLabelText("Poster"), "0:12.5");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", VIDEO).map((request) => request.body)).toEqual([{ posterTime: 12.5 }]);
    });
  });

  test("uploads a poster image, and refuses a file that is not one", async () => {
    const api = fakeOrganization().on("POST", `${VIDEO}/poster`, reply({ status: "updated", videoId: "vid_weekly" }));
    const { user } = await renderInApp(<FileSettings video={videoDetail()} canManage />);
    const input = screen.getByLabelText("Poster image");

    await user.upload(input, new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(await screen.findByText("Choose a JPEG, PNG or WebP image")).toBeVisible();
    expect(api.requestsTo("POST", `${VIDEO}/poster`)).toHaveLength(0);

    await user.upload(input, new File(["x"], "poster.png", { type: "image/png" }));
    await waitFor(() => {
      expect(api.requestsTo("POST", `${VIDEO}/poster`)).toHaveLength(1);
    });
  });

  test("offers someone who may only edit the video its poster and nothing else", async () => {
    fakeOrganization();
    await renderInApp(<FileSettings video={videoDetail()} canManage={false} />, { role: "member" });

    expect(screen.getByLabelText("Poster")).toBeVisible();
    expect(screen.queryByLabelText("Files to download")).not.toBeInTheDocument();
  });
});
