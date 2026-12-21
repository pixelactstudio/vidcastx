// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { OrganizationDefaultsPage } from "#app/features/settings/components/organization-defaults-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const SETTINGS = "/api/v1/organization/settings";
const WATERMARK = "/api/v1/organization/watermark";

const stored = {
  defaultVisibility: "private",
  defaultFolderId: null,
  requireTwoFactor: false,
  requireReview: false,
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
  liveCaptionsEnabled: false,
  encodingPreset: null,
  brandName: null,
  brandAccentColor: null,
  showViewCount: true,
  brandLogoUrl: null,
  brandPlayerColor: null,
  watchPageEnabled: true,
  embedEnabled: true,
  embedDomains: null,
  ipAllowList: null,
  ipDenyList: null,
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
    )
    .on("GET", WATERMARK, reply({ text: null, position: "bottom-right", opacity: 60 }))
    .on("PATCH", WATERMARK, ({ body }) =>
      reply({
        text: null,
        position: "bottom-right",
        opacity: 60,
        ...(typeof body === "object" && body !== null ? body : {}),
      }),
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
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        { trashRetentionDays: 7, sourceRetentionDays: 90, playbackTokenTtlSeconds: 900 },
      ]);
    });
  });

  test("makes members' videos wait for review", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "owner" });

    await user.click(await screen.findByRole("switch", { name: "Review before publishing" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        expect.objectContaining({ requireReview: true }),
      ]);
    });
  });

  test("turns AI off for the organization", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "owner" });

    await user.click(await screen.findByRole("switch", { name: "Run AI on new videos" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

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
    await user.click(screen.getByRole("switch", { name: "HEVC (H.265)" }));
    await user.click(screen.getByRole("switch", { name: "Encrypt segments (AES-128)" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        {
          defaultMp4Support: "capped-1080p",
          maxResolution: 2160,
          encodingPreset: null,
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
      .on("GET", WATERMARK, reply({ text: null, position: "bottom-right", opacity: 60 }))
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
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        expect.objectContaining({ defaultMp4Support: null, maxResolution: null }),
      ]);
    });
  });

  test("turns the watch page off and locks the embed to two sites (CFGO-12, MKT-03)", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "admin" });

    await user.click(await screen.findByRole("switch", { name: "Public watch page" }));
    await user.type(screen.getByLabelText("Allowed embed domains"), "example.com{Enter}*.acme.io");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        {
          watchPageEnabled: false,
          showViewCount: true,
          embedEnabled: true,
          embedDomains: ["example.com", "*.acme.io"],
        },
      ]);
    });
  });

  test("refuses a URL in the embed domains before saving", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "admin" });

    await user.type(await screen.findByLabelText("Allowed embed domains"), "https://example.com/page");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText(/is not a host name/)).toBeVisible();
    expect(api.requestsTo("PATCH", SETTINGS)).toHaveLength(0);
  });

  test("saves the networks that may and may not play (MKT-06)", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "owner" });

    await user.type(await screen.findByLabelText("Allowed addresses"), "10.0.0.0/8");
    await user.type(screen.getByLabelText("Blocked addresses"), "10.0.0.7");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        { ipAllowList: ["10.0.0.0/8"], ipDenyList: ["10.0.0.7"] },
      ]);
    });
  });

  test("saves the player colour with the branding (WEB-27)", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "owner" });

    await user.type(await screen.findByLabelText("Player colour"), "#ff5500");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        expect.objectContaining({ brandPlayerColor: "#ff5500" }),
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
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  });

  test("burns a watermark into new videos (MKT-37)", async () => {
    const api = fakeSettingsServer();
    const { user } = await renderInApp(<OrganizationDefaultsPage />, { role: "admin" });

    await user.type(await screen.findByLabelText("Watermark text"), "Acme confidential");
    await user.click(screen.getByRole("radio", { name: "Top left" }));
    const opacity = screen.getByLabelText("Opacity (%)");
    await user.clear(opacity);
    await user.type(opacity, "40");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", WATERMARK).map((request) => request.body)).toEqual([
        { text: "Acme confidential", position: "top-left", opacity: 40 },
      ]);
    });
  });
});
