// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStreamsPage } from "#app/features/live-streams/components/live-streams-page";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { liveStream, liveStreamWithKey } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const ROUTES = ["/live/$liveStreamId"];

function list(streams: LiveStream[]) {
  return { page: 1, limit: 100, total: streams.length, nextCursor: null, liveStreams: streams };
}

/** The streams the API would answer for the list's filters. */
function matching(streams: LiveStream[], query: URLSearchParams) {
  const q = query.get("q")?.toLowerCase() ?? "";
  const status = query.get("status");
  return streams.filter(
    (stream) =>
      stream.name.toLowerCase().includes(q) &&
      (query.get("live") !== "true" || isLiveStatus(stream.status)) &&
      (status === null || stream.status === status),
  );
}

const ROOT = { folder: null, folders: [], pinnedFolders: [], videos: [], pinnedVideos: [], ancestors: [] };
const MARKETING = { id: "fld_marketing", name: "Marketing", parentId: null };

/** A fake API whose list grows as streams are created, with a folder to save recordings in. */
function fakeLiveServer(initial: LiveStream[], dvrMaxSeconds = 14_400) {
  const streams = [...initial];
  const api = installFakeApi()
    .on("GET", "/api/v1/live-streams", ({ query }) => reply(list(matching(streams, query))))
    .on("GET", "/api/v1/live-streams/limits", () => reply({ dvrMaxSeconds }))
    .on("GET", "/api/v1/organization/settings", () => reply({ liveCaptionsEnabled: false }))
    .on("GET", "/api/v1/folders/fld_marketing", () => reply(MARKETING))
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

type User = Awaited<ReturnType<typeof renderInApp>>["user"];

async function openCreate(user: User) {
  await user.click(await screen.findByRole("button", { name: "Create live stream" }));
  return screen.findByRole("dialog", { name: "Create a live stream" });
}

async function openSection(user: User, dialog: HTMLElement, name: RegExp) {
  await user.click(within(dialog).getByRole("button", { name }));
}

describe("Live streams page", () => {
  test("lists each stream with its status, mode and visibility, linking to its page", async () => {
    const api = fakeLiveServer([
      liveStream({
        id: "ls_a",
        name: "Town hall",
        status: "active",
        mode: "passthrough",
        latency: "low",
        visibility: "public",
        viewers: 1032,
      }),
      liveStream({ id: "ls_b", name: "Office hours", status: "disabled", liveCaptions: true, webrtcPlayback: true }),
    ]);
    await renderInApp(<LiveStreamsPage />, { paths: ROUTES });

    const townHall = within(await screen.findByRole("row", { name: /Town hall/ }));
    expect(townHall.getByText("Live")).toBeVisible();
    expect(townHall.getByText("Passthrough")).toBeVisible();
    expect(townHall.getByText("LL-HLS")).toBeVisible();
    expect(townHall.getByText("Public")).toBeVisible();
    expect(townHall.getByText("Dec 8, 2026")).toBeVisible();
    expect(townHall.getByText("1,032")).toBeVisible();
    expect(townHall.getByRole("link", { name: "Town hall" })).toHaveAttribute("href", "/live/ls_a");
    const officeHours = within(screen.getByRole("row", { name: /Office hours/ }));
    expect(officeHours.getByText("Disabled")).toBeVisible();
    expect(officeHours.getByText("Standard")).toBeVisible();
    expect(officeHours.getByText("CC")).toBeVisible();
    expect(officeHours.getByText("WebRTC")).toBeVisible();
    // The API keeps the order: live streams first, over every page.
    expect(api.requestsTo("GET", "/api/v1/live-streams")[0]?.query.get("sort")).toBe("state");
  });

  test("asks the API for the streams of a status and a name, and clears both", async () => {
    const api = fakeLiveServer([
      liveStream({ id: "ls_a", name: "Town hall", status: "active" }),
      liveStream({ id: "ls_b", name: "Office hours", status: "idle" }),
    ]);
    const { user } = await renderInApp(<LiveStreamsPage />, { paths: ROUTES });
    await screen.findByRole("row", { name: /Town hall/ });

    await user.click(screen.getByRole("radio", { name: "Live now" }));
    await waitFor(() => {
      expect(screen.queryByRole("row", { name: /Office hours/ })).not.toBeInTheDocument();
    });
    expect(screen.getByRole("row", { name: /Town hall/ })).toBeVisible();

    await user.type(screen.getByLabelText("Filter by name"), "office");
    expect(await screen.findByText("No streams match")).toBeVisible();
    const last = api.requestsTo("GET", "/api/v1/live-streams").at(-1);
    expect([last?.query.get("live"), last?.query.get("q")]).toEqual(["true", "office"]);

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByRole("row", { name: /Office hours/ })).toBeVisible();
  });

  test("invites the first stream when there are none, without filters", async () => {
    fakeLiveServer([]);
    await renderInApp(<LiveStreamsPage />);

    expect(await screen.findByText("No live streams yet")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Create live stream" })).toHaveLength(1);
    expect(screen.queryByLabelText("Filter by name")).not.toBeInTheDocument();
  });

  test("offers viewers nothing to create", async () => {
    fakeLiveServer([]);
    await renderInApp(<LiveStreamsPage />, { role: "viewer" });

    expect(await screen.findByText("No live streams yet")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create live stream" })).not.toBeInTheDocument();
  });

  test("says live streaming is off when the server answers 404", async () => {
    installFakeApi().on("GET", "/api/v1/live-streams", failure(404, "Not found"));
    await renderInApp(<LiveStreamsPage />);

    expect(await screen.findByText("Live streaming is off")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create live stream" })).not.toBeInTheDocument();
  });

  test("tells a person limited to some folders why there is nothing here, without asking", async () => {
    const api = installFakeApi();
    await renderInApp(<LiveStreamsPage />, { folderLimited: true });

    expect(await screen.findByText("You can see some folders only")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create live stream" })).not.toBeInTheDocument();
    expect(api.requestsTo("GET", "/api/v1/live-streams")).toHaveLength(0);
  });

  test("says when the streams could not be loaded", async () => {
    installFakeApi().on("GET", "/api/v1/live-streams", failure(500, "The database is unavailable"));
    await renderInApp(<LiveStreamsPage />);

    expect(await screen.findByText("Could not load the live streams")).toBeVisible();
    expect(screen.getByText("The server did not answer. Streams that are live go on.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("keeps the streams on screen when more of them could not be loaded", async () => {
    installFakeApi().on("GET", "/api/v1/live-streams", ({ query }) =>
      query.get("cursor") === "next"
        ? failure(503, "Try later")
        : reply({ ...list([liveStream({ name: "Town hall" })]), total: 2, nextCursor: "next" }),
    );
    const { user, queryClient } = await renderInApp(<LiveStreamsPage />, { paths: ROUTES });
    await screen.findAllByText("Town hall");

    await user.click(screen.getByRole("button", { name: "Load more" }));

    await waitFor(() => {
      expect(
        queryClient
          .getQueryCache()
          .getAll()
          .map((query) => query.state.status),
      ).toContain("error");
    });
    expect(screen.getAllByText("Town hall").length).toBeGreaterThan(0);
    expect(screen.queryByText("Could not load the live streams")).not.toBeInTheDocument();
  });

  test("creates a stream with every setting, shows its key once, then opens its page", async () => {
    const api = fakeLiveServer([]);
    const { user, router } = await renderInApp(<LiveStreamsPage />, { paths: ROUTES });
    await screen.findByText("No live streams yet");

    const dialog = await openCreate(user);
    await user.type(within(dialog).getByLabelText("Name"), "  Launch day  ");
    await user.click(within(dialog).getByLabelText("Folder for recordings"));
    await user.click(await screen.findByRole("button", { name: "Marketing" }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText("Folder for recordings")).toHaveTextContent("Marketing");
    });
    await user.click(within(dialog).getByRole("radio", { name: /^Public/ }));
    await openSection(user, dialog, /^Delivery/);
    await user.click(within(dialog).getByRole("radio", { name: /^Passthrough/ }));
    await openSection(user, dialog, /^Sessions/);
    const reconnect = within(dialog).getByLabelText("Reconnect window");
    await user.clear(reconnect);
    await user.type(reconnect, "120");
    const dvr = within(dialog).getByLabelText("DVR window");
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
    expect(within(reveal).getByLabelText("RTMP address for FFmpeg")).toHaveValue(created.publish.rtmpPublishUrl);
    expect(within(reveal).getByLabelText("SRT address")).toHaveValue(created.publish.srtPublishUrl);
    expect(within(reveal).getByText("You see the stream key only now")).toBeVisible();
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

    const dialog = await openCreate(user);
    await user.type(within(dialog).getByLabelText("Name"), "Panel");
    await openSection(user, dialog, /^Delivery/);
    await openSection(user, dialog, /^Live captions/);

    await user.click(within(dialog).getByRole("radio", { name: /^Low/ }));
    // Base UI renders the switch as a span, so it is disabled through aria-disabled, not the disabled attribute.
    expect(within(dialog).getByRole("switch", { name: "Caption the stream as it happens" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(within(dialog).getByRole("radio", { name: /6 to 10 s behind/ }));

    await user.click(within(dialog).getByRole("switch", { name: "Caption the stream as it happens" }));
    expect(within(dialog).getByRole("radio", { name: /^Low/ })).toHaveAttribute("aria-disabled", "true");
    await user.selectOptions(within(dialog).getByLabelText("Spoken language"), "es");
    await user.click(within(dialog).getByRole("switch", { name: "Playback in under a second over WebRTC" }));
    await openSection(user, dialog, /^Developer fields/);
    await user.type(within(dialog).getByLabelText("External ID (optional)"), "event_9");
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

    const dialog = await openCreate(user);
    await openSection(user, dialog, /^Sessions/);
    const reconnect = within(dialog).getByLabelText("Reconnect window");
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

    const dialog = await openCreate(user);
    await openSection(user, dialog, /^Sessions/);
    expect(await within(dialog).findByText(/This server allows up to 60 minutes/)).toBeVisible();
    await user.type(within(dialog).getByLabelText("Name"), "Long one");
    const dvr = within(dialog).getByLabelText("DVR window");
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

    const dialog = await openCreate(user);
    await openSection(user, dialog, /^Sessions/);
    await waitFor(() => {
      expect(within(dialog).queryByLabelText("DVR window")).not.toBeInTheDocument();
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

    const dialog = await openCreate(user);
    await user.type(within(dialog).getByLabelText("Name"), "One too many");
    await user.click(within(dialog).getByRole("button", { name: "Create live stream" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/live-streams")).toHaveLength(1);
    });
    expect(screen.getByRole("dialog", { name: "Create a live stream" })).toBeVisible();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
