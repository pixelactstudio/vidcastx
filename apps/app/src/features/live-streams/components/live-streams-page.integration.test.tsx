// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStreamsPage } from "#app/features/live-streams/components/live-streams-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { liveStream, liveStreamWithKey } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const ROUTES = ["/live/$liveStreamId"];

function list(streams: LiveStream[]) {
  return { page: 1, limit: 100, total: streams.length, nextCursor: null, liveStreams: streams };
}

const ROOT = { folder: null, folders: [], pinnedFolders: [], videos: [], pinnedVideos: [], ancestors: [] };
const MARKETING = { id: "fld_marketing", name: "Marketing", parentId: null };

/** A fake API whose list grows as streams are created, with a folder to save recordings in. */
function fakeLiveServer(initial: LiveStream[], dvrMaxSeconds = 14_400) {
  const streams = [...initial];
  const api = installFakeApi()
    .on("GET", "/api/v1/live-streams", () => reply(list(streams)))
    .on("GET", "/api/v1/live-streams/limits", () => reply({ dvrMaxSeconds }))
    .on("GET", "/api/v1/organization/settings", () => reply({ liveCaptionsEnabled: false }))
    .on("GET", "/api/v1/live-streams/:id/health", () =>
      reply({ status: "active", health: null, framesInError: null, bitrateHistory: [] }),
    )
    .on("GET", "/api/v1/folders/browse", ({ query }) =>
      reply(
        query.get("parentId") === "fld_marketing"
          ? { ...ROOT, ancestors: [MARKETING] }
          : { ...ROOT, folders: [{ ...MARKETING, pinned: false, createdAt: new Date(), updatedAt: new Date() }] },
      ),
    )
    .on("POST", "/api/v1/live-streams", ({ body }) => {
      const name = typeof body === "object" && body !== null && "name" in body ? String(body.name) : "";
      const created = liveStreamWithKey({ id: "ls_newStreamAAAAAAAAAAAA", name });
      streams.unshift(liveStream({ id: created.id, name }));
      return reply(created);
    });
  return api;
}

describe("Live streams page", () => {
  test("lists each stream with its status, delivery and viewers, linking to its page", async () => {
    fakeLiveServer([
      liveStream({
        id: "ls_a",
        name: "Town hall",
        status: "active",
        mode: "passthrough",
        visibility: "public",
        viewers: 1032,
      }),
      liveStream({ id: "ls_b", name: "Office hours", status: "disabled" }),
    ]);
    await renderInApp(<LiveStreamsPage />, { paths: ROUTES });

    const townHall = within(await screen.findByRole("row", { name: /Town hall/ }));
    expect(townHall.getByText("Live")).toBeVisible();
    expect(townHall.getByText("Passthrough")).toBeVisible();
    expect(townHall.getByText(/Public/)).toBeVisible();
    expect(townHall.getByText("1,032")).toBeVisible();
    expect(townHall.getByRole("link", { name: "Town hall" })).toHaveAttribute("href", "/live/ls_a");
    const officeHours = within(screen.getByRole("row", { name: /Office hours/ }));
    expect(officeHours.getByText("Disabled")).toBeVisible();
    expect(officeHours.getByText("Standard")).toBeVisible();
    expect(officeHours.getByText("Never")).toBeVisible();

    const now = within(screen.getByRole("list", { name: "Live now" }));
    expect(now.getByText("1,032 watching")).toBeVisible();
    expect(now.getByRole("link", { name: "Open Town hall" })).toHaveAttribute("href", "/live/ls_a");
  });

  test("filters the list by status and by name", async () => {
    fakeLiveServer([
      liveStream({ id: "ls_a", name: "Town hall", status: "active", latency: "low" }),
      liveStream({ id: "ls_b", name: "Office hours", status: "idle", liveCaptions: true }),
    ]);
    const { user } = await renderInApp(<LiveStreamsPage />, { paths: ROUTES });
    await screen.findByRole("row", { name: /Town hall/ });
    expect(within(screen.getByRole("row", { name: /Town hall/ })).getByText("Low-Latency HLS")).toBeVisible();
    expect(within(screen.getByRole("row", { name: /Office hours/ })).getByText("CC")).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "Live · 1" }));
    expect(screen.queryByRole("row", { name: /Office hours/ })).not.toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Town hall/ })).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "All · 2" }));
    await user.type(screen.getByLabelText("Filter by name"), "office");
    expect(screen.queryByRole("row", { name: /Town hall/ })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Filter by name"), "zzz");
    expect(screen.getByText("No streams match")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("row", { name: /Town hall/ })).toBeVisible();
  });

  test("invites the first stream when there are none", async () => {
    fakeLiveServer([]);
    await renderInApp(<LiveStreamsPage />);

    expect(await screen.findByText("No live streams yet")).toBeVisible();
  });

  test("says live streaming is off when the server answers 404", async () => {
    installFakeApi().on("GET", "/api/v1/live-streams", failure(404, "Not found"));
    await renderInApp(<LiveStreamsPage />);

    expect(await screen.findByText("Live streaming is off")).toBeVisible();
    expect(screen.queryByRole("button", { name: "New live stream" })).not.toBeInTheDocument();
  });

  test("says why the streams could not be loaded", async () => {
    installFakeApi().on("GET", "/api/v1/live-streams", failure(500, "The database is unavailable"));
    await renderInApp(<LiveStreamsPage />);

    expect(await screen.findByText("Could not load the live streams")).toBeVisible();
    expect(screen.getByText("The database is unavailable")).toBeVisible();
  });

  test("creates a stream with every setting, shows its key once, then opens its page", async () => {
    const api = fakeLiveServer([]);
    const { user, router } = await renderInApp(<LiveStreamsPage />, { paths: ROUTES });
    await screen.findByText("No live streams yet");

    await user.click(screen.getByRole("button", { name: "New live stream" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a live stream" });
    await user.type(within(dialog).getByLabelText("Name"), "  Launch day  ");
    await user.click(await within(dialog).findByRole("button", { name: "Marketing" }));
    await within(dialog).findByRole("button", { name: "Marketing" });
    await user.click(within(dialog).getByRole("radio", { name: /^Public/ }));
    await user.click(within(dialog).getByRole("radio", { name: /^Passthrough/ }));
    await user.click(within(dialog).getByRole("button", { name: "More settings" }));
    const reconnect = within(dialog).getByLabelText("Reconnect window (seconds)");
    await user.clear(reconnect);
    await user.type(reconnect, "120");
    const dvr = within(dialog).getByLabelText("DVR window (minutes)");
    await user.clear(dvr);
    await user.type(dvr, "30");
    await user.click(within(dialog).getByRole("switch", { name: "Record each session as a video" }));
    await user.click(within(dialog).getByRole("button", { name: "Create live stream" }));

    const reveal = await screen.findByRole("alertdialog", { name: "Your new live stream" });
    expect(api.requestsTo("POST", "/api/v1/live-streams").map((request) => request.body)).toEqual([
      {
        name: "Launch day",
        folderId: "fld_marketing",
        visibility: "public",
        mode: "passthrough",
        latency: "standard",
        reconnectWindowSeconds: 120,
        dvrWindowSeconds: 1800,
        recordingEnabled: false,
        liveCaptions: false,
        webrtcPlayback: false,
      },
    ]);
    const created = liveStreamWithKey({ id: "ls_newStreamAAAAAAAAAAAA" });
    expect(within(reveal).getByLabelText("Server")).toHaveValue("rtmp://live.example.test:1935/live");
    expect(within(reveal).getByLabelText("Stream key")).toHaveValue(created.publish.obsStreamKey);
    expect(within(reveal).getByLabelText("RTMP URL (FFmpeg)")).toHaveValue(created.publish.rtmpPublishUrl);
    expect(within(reveal).getByLabelText("SRT URL")).toHaveValue(created.publish.srtPublishUrl);
    expect(within(reveal).getByText(/only time the stream key is shown/)).toBeVisible();
    expect(within(reveal).getByRole("button", { name: "Copy OBS settings" })).toBeVisible();

    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog", { name: "Your new live stream" })).toBeVisible();

    await user.click(within(reveal).getByRole("button", { name: "I have saved it" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/live/ls_newStreamAAAAAAAAAAAA");
    });
    expect(document.body).not.toHaveTextContent(created.streamKey);
  });

  test("offers live captions, WebRTC and developer fields, and keeps captions and low latency apart", async () => {
    const api = fakeLiveServer([]);
    const { user } = await renderInApp(<LiveStreamsPage />, { paths: ROUTES });
    await screen.findByText("No live streams yet");

    await user.click(screen.getByRole("button", { name: "New live stream" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a live stream" });
    await user.type(within(dialog).getByLabelText("Name"), "Panel");

    await user.click(within(dialog).getByRole("radio", { name: /^Low-Latency HLS/ }));
    // Base UI renders the switch as a span, so it is disabled through aria-disabled, not the disabled attribute.
    expect(within(dialog).getByRole("switch", { name: "Caption the stream as it happens" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(within(dialog).getByRole("radio", { name: /Works everywhere/ }));

    await user.click(within(dialog).getByRole("switch", { name: "Caption the stream as it happens" }));
    expect(within(dialog).getByRole("radio", { name: /^Low-Latency HLS/ })).toHaveAttribute("aria-disabled", "true");
    await user.selectOptions(within(dialog).getByLabelText("Spoken language"), "es");
    await user.click(within(dialog).getByRole("button", { name: "More settings" }));
    await user.click(within(dialog).getByRole("switch", { name: "Sub-second playback over WebRTC" }));
    await user.type(within(dialog).getByLabelText("External ID"), "event_9");
    await user.click(within(dialog).getByRole("button", { name: "Create live stream" }));

    await screen.findByRole("alertdialog", { name: "Your new live stream" });
    expect(api.requestsTo("POST", "/api/v1/live-streams").map((request) => request.body)).toEqual([
      expect.objectContaining({
        name: "Panel",
        latency: "standard",
        liveCaptions: true,
        liveCaptionsLanguage: "es",
        webrtcPlayback: true,
        externalId: "event_9",
      }),
    ]);
  });

  test("asks for a name and a reconnect window it can use before creating", async () => {
    const api = fakeLiveServer([]);
    const { user } = await renderInApp(<LiveStreamsPage />);
    await screen.findByText("No live streams yet");

    await user.click(screen.getByRole("button", { name: "New live stream" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "More settings" }));
    const reconnect = within(dialog).getByLabelText("Reconnect window (seconds)");
    await user.clear(reconnect);
    await user.type(reconnect, "4000");
    await user.click(within(dialog).getByRole("button", { name: "Create live stream" }));

    expect(await within(dialog).findByText("Enter a name")).toBeVisible();
    expect(within(dialog).getByText("Use at most 1800 seconds (30 minutes)")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/live-streams")).toHaveLength(0);
  });

  test("takes a DVR window up to the server's limit, and offers none when the server has DVR off", async () => {
    const api = fakeLiveServer([], 3600);
    const { user } = await renderInApp(<LiveStreamsPage />);
    await screen.findByText("No live streams yet");

    await user.click(screen.getByRole("button", { name: "New live stream" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/this server allows up to 60 minutes/)).toBeVisible();
    await user.type(within(dialog).getByLabelText("Name"), "Long one");
    const dvr = within(dialog).getByLabelText("DVR window (minutes)");
    await user.clear(dvr);
    await user.type(dvr, "61");
    await user.click(within(dialog).getByRole("button", { name: "Create live stream" }));
    expect(await within(dialog).findByText("Use at most 60 minutes on this server")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/live-streams")).toHaveLength(0);

    await user.clear(dvr);
    await user.type(dvr, "60");
    await user.click(within(dialog).getByRole("button", { name: "Create live stream" }));
    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/live-streams").map((request) => request.body)).toEqual([
        expect.objectContaining({ name: "Long one", dvrWindowSeconds: 3600 }),
      ]);
    });
  });

  test("leaves the DVR window out of the form when the server has DVR off", async () => {
    const api = fakeLiveServer([], 0);
    const { user } = await renderInApp(<LiveStreamsPage />);
    await screen.findByText("No live streams yet");

    await user.click(screen.getByRole("button", { name: "New live stream" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).queryByLabelText("DVR window (minutes)")).not.toBeInTheDocument();
    });
    await user.type(within(dialog).getByLabelText("Name"), "No DVR");
    await user.click(within(dialog).getByRole("button", { name: "Create live stream" }));
    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/live-streams").map((request) => request.body)).toEqual([
        expect.objectContaining({ name: "No DVR", dvrWindowSeconds: 0 }),
      ]);
    });
  });

  test("keeps the create dialog open when the API refuses the stream", async () => {
    const api = fakeLiveServer([]);
    api.on(
      "POST",
      "/api/v1/live-streams",
      failure(409, "This organization already has the maximum of 10 live streams"),
    );
    const { user } = await renderInApp(<LiveStreamsPage />);
    await screen.findByText("No live streams yet");

    await user.click(screen.getByRole("button", { name: "New live stream" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "One too many");
    await user.click(within(dialog).getByRole("button", { name: "Create live stream" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/live-streams")).toHaveLength(1);
    });
    expect(screen.getByRole("dialog", { name: "Create a live stream" })).toBeVisible();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
