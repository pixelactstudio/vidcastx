// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { OrganizationDefaultsPage } from "#app/features/settings/components/organization-defaults-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const SETTINGS = "/api/v1/organization/settings";

const stored = {
  defaultVisibility: "private",
  defaultFolderId: null,
  aiEnabled: true,
  aiCaptions: true,
  aiChapters: true,
  aiSummary: true,
  aiTranslation: true,
  captionLanguages: null,
  trashRetentionDays: null,
  sourceRetentionDays: null,
  playbackTokenTtlSeconds: null,
  defaultMp4Support: null,
  maxResolution: null,
  hevcEnabled: false,
  av1Enabled: false,
  hlsEncryption: false,
  liveLatency: "standard",
  liveDvrWindowSeconds: 0,
  liveRecordingEnabled: true,
  liveReconnectWindowSeconds: 60,
  liveRecordingVisibility: null,
  brandName: null,
  brandAccentColor: null,
  brandLogoUrl: null,
  updatedAt: "2026-12-10T00:00:00.000Z",
  instanceDefaults: {
    captionLanguages: ["es"],
    trashRetentionDays: 30,
    sourceRetentionDays: 0,
    playbackTokenTtlSeconds: 3600,
    liveDvrMaxSeconds: 14_400,
  },
};

function fakeSettingsServer() {
  return installFakeApi()
    .on("GET", SETTINGS, reply(stored))
    .on("PATCH", SETTINGS, ({ body }) =>
      reply(typeof body === "object" && body !== null ? { ...stored, ...body } : stored),
    )
    .on(
      "GET",
      "/api/v1/folders/browse",
      reply({ folder: null, folders: [], pinnedFolders: [], videos: [], pinnedVideos: [], ancestors: [] }),
    );
}

describe("Defaults page", () => {
  test("saves the trash and source retention and token lifetime an admin sets", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "admin" });

    const days = await screen.findByLabelText("Keep trashed videos for (days)");
    await user.type(days, "7");
    await user.type(screen.getByLabelText("Keep source files for (days)"), "90");
    await user.type(screen.getByLabelText("Playback token lifetime (minutes)"), "15");
    await user.click(screen.getAllByRole("button", { name: "Save" })[3] ?? days);

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        { trashRetentionDays: 7, sourceRetentionDays: 90, playbackTokenTtlSeconds: 900 },
      ]);
    });
  });

  test("turns AI off for the organization", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "owner" });

    await user.click(await screen.findByRole("switch", { name: "Run AI on new videos" }));
    await user.click(screen.getAllByRole("button", { name: "Save" })[2] ?? document.body);

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        expect.objectContaining({ aiEnabled: false, captionLanguages: null }),
      ]);
    });
  });

  test("saves downloads, 4K, HEVC and encryption as the media defaults", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "admin" });

    await user.selectOptions(await screen.findByLabelText("Downloads"), "capped-1080p");
    await user.selectOptions(screen.getByLabelText("Highest resolution"), "2160");
    await user.click(screen.getByRole("switch", { name: "HEVC renditions" }));
    await user.click(screen.getByRole("switch", { name: "Encrypt segments (AES-128)" }));
    await user.click(screen.getAllByRole("button", { name: "Save" })[1] ?? document.body);

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        {
          defaultMp4Support: "capped-1080p",
          maxResolution: 2160,
          hevcEnabled: true,
          av1Enabled: false,
          hlsEncryption: true,
        },
      ]);
    });
  });

  test("sends null for the server's default resolution and no downloads", async () => {
    const api = installFakeApi()
      .on("GET", SETTINGS, reply({ ...stored, defaultMp4Support: "audio-only", maxResolution: 1440 }))
      .on("PATCH", SETTINGS, reply(stored))
      .on(
        "GET",
        "/api/v1/folders/browse",
        reply({ folder: null, folders: [], pinnedFolders: [], videos: [], pinnedVideos: [], ancestors: [] }),
      );
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "owner" });

    const downloads = await screen.findByLabelText("Downloads");
    expect(downloads).toHaveValue("audio-only");
    expect(screen.getByLabelText("Highest resolution")).toHaveValue("1440");
    await user.selectOptions(downloads, "none");
    await user.selectOptions(screen.getByLabelText("Highest resolution"), "");
    await user.click(screen.getAllByRole("button", { name: "Save" })[1] ?? document.body);

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        expect.objectContaining({ defaultMp4Support: null, maxResolution: null }),
      ]);
    });
  });

  test("shows members the settings without save buttons", async () => {
    fakeSettingsServer();
    await renderInApp(<OrganizationDefaultsPage />, { role: "member" });

    // Base UI renders the switch as a span, so it is disabled through aria-disabled.
    expect(await screen.findByRole("switch", { name: "Run AI on new videos" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByLabelText("Keep trashed videos for (days)")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
});
