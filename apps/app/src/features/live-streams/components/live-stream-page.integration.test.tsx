// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { LiveSession, LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStreamPage } from "#app/features/live-streams/components/live-stream-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { liveStream, liveStreamWithKey } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

// The real player loads Video.js and fetches playback metadata; the page only has to hand it the right stream.
vi.mock("@vidcastx/player/react", () => ({
  VidcastxPlayer: ({ playbackId, token }: { playbackId: string; token?: string | null }) => (
    <div data-testid="player" data-playback-id={playbackId} data-token={token ?? ""} />
  ),
}));

const ID = "ls_V1StGXR8Z5jdHi6BmyT2a";
const ITEM = `/api/v1/live-streams/${ID}`;
const ROUTES = ["/live/streams", "/videos/$videoId"];
const NEW_KEY = `ls_V1StGXR8Z5jdHi6BmyT2a_${"NEWkey".repeat(5)}12`;

const HEALTH = {
  measuredAt: new Date(Date.now() - 3000).toISOString(),
  sampleSeconds: 6,
  width: 1920,
  height: 1080,
  frameRate: 30,
  videoBitrateKbps: 5980,
  keyframeIntervalSeconds: 2,
};

const MEASURED = { health: HEALTH, framesInError: 0, bitrateHistory: [] };

function session(overrides: Partial<LiveSession> = {}): LiveSession {
  return {
    id: "lss_one",
    liveStreamId: ID,
    latency: "standard",
    startedAt: new Date("2026-12-08T10:00:00Z"),
    endedAt: new Date("2026-12-08T10:45:30Z"),
    endReason: "disconnected",
    endMessage: null,
    recordingVideoId: "vid_recording",
    recordingStatus: "ready",
    peakViewers: 188,
    ...overrides,
  };
}

/** A fake API for one stream; the actions move it between statuses as the real one does. */
function fakeStreamServer(initial: Partial<LiveStream> = {}, sessions: LiveSession[] = []) {
  let stream = liveStream(initial);
  const api = installFakeApi()
    .on("GET", ITEM, () => reply(stream))
    .on("GET", `${ITEM}/sessions`, () => reply({ nextCursor: null, sessions }))
    .on("GET", `${ITEM}/simulcast-targets`, reply({ simulcastTargets: [] }))
    .on("GET", `${ITEM}/health`, () => reply({ status: stream.status, ...MEASURED }))
    .on("POST", `${ITEM}/playback-token`, reply({ token: "jwt.preview", expiresAt: "2026-12-09T14:00:00.000Z" }))
    .on("GET", "/api/v1/live-streams", () =>
      reply({ page: 1, limit: 100, total: 1, nextCursor: null, liveStreams: [stream] }),
    )
    .on("POST", `${ITEM}/reset-stream-key`, () => reply(liveStreamWithKey(initial, NEW_KEY)))
    .on("POST", `${ITEM}/disable`, () => {
      stream = { ...stream, status: "disabled" };
      return reply(stream);
    })
    .on("POST", `${ITEM}/enable`, () => {
      stream = { ...stream, status: "idle" };
      return reply(stream);
    })
    .on("POST", `${ITEM}/complete`, () => {
      stream = { ...stream, status: "idle" };
      return reply(stream);
    })
    .on("DELETE", ITEM, reply({ status: "deleted", id: ID }))
    .on("PATCH", ITEM, ({ body }) => {
      stream = { ...stream, ...(typeof body === "object" && body !== null ? body : {}) };
      return reply(stream);
    })
    .on("GET", "/api/v1/live-streams/limits", reply({ dvrMaxSeconds: 14_400 }))
    .on(
      "GET",
      "/api/v1/folders/browse",
      reply({ folder: null, folders: [], pinnedFolders: [], videos: [], pinnedVideos: [], ancestors: [] }),
    );
  return api;
}

type User = Awaited<ReturnType<typeof renderInApp>>["user"];

async function openTab(user: User, name: RegExp) {
  await user.click(await screen.findByRole("tab", { name }));
}

async function chooseAction(user: User, name: string) {
  await user.click(await screen.findByRole("button", { name: "Stream actions" }));
  await user.click(await screen.findByRole("menuitem", { name }));
}

/** The health card's cell under `label`, as one string. */
async function healthCell(label: string) {
  return (await screen.findByText(label)).closest("div");
}

describe("Live stream page", () => {
  test("shows where to connect, with the key masked and OBS settings to copy", async () => {
    fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByRole("heading", { name: "Town hall" })).toBeVisible();
    expect(screen.getByLabelText("Server (RTMP)")).toHaveValue("rtmp://live.example.test:1935/live");
    expect(screen.getByLabelText("Server (SRT)")).toHaveValue("srt://live.example.test:8890");
    expect(screen.getByLabelText("Stream key")).toHaveValue("••••••••••••••••••••••••••••••••");
    expect(screen.getByText(/shown only when the stream is created and when the key is reset/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Every OBS setting" }));
    const obs = within(screen.getByRole("table", { name: "OBS settings" }));
    expect(obs.getByRole("row", { name: /Keyframe interval 2 s/ })).toBeVisible();
    expect(obs.getByRole("row", { name: /Server rtmp:\/\/live.example.test:1935\/live/ })).toBeVisible();
    expect(obs.getByRole("row", { name: /Bitrate 6000 kbps for 1080p30/ })).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy OBS settings" })).toBeVisible();
  });

  test("shows the RTMPS server when the install has one", async () => {
    fakeStreamServer({
      ingest: {
        rtmpUrl: "rtmp://live.example.test:1935/live",
        rtmpsUrl: "rtmps://live.example.test:1936/live",
        srtUrl: "srt://live.example.test:8890",
        serverId: "default",
      },
    });
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByLabelText("Server (RTMPS)")).toHaveValue("rtmps://live.example.test:1936/live");
  });

  test("edits the settings, sending only what changed", async () => {
    const api = fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await openTab(user, /Settings/);
    const form = await screen.findByRole("form", { name: "Live stream settings" });
    expect(within(form).getByLabelText("Name")).toHaveValue("Town hall");
    await user.type(within(form).getByLabelText("Name"), " live");
    await user.click(within(form).getByRole("radio", { name: /^Low-Latency HLS/ }));
    await user.click(within(form).getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", ITEM).map((request) => request.body)).toEqual([
        { name: "Town hall live", latency: "low" },
      ]);
    });
    expect(await screen.findByRole("heading", { name: "Town hall live" })).toBeVisible();
  });

  test("shows members the settings without an editor", async () => {
    fakeStreamServer({ liveCaptions: true, liveCaptionsLanguage: "es", dvrWindowSeconds: 1800 });
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />, { role: "member" });

    await openTab(user, /Settings/);

    expect((await screen.findByText("DVR window")).closest("div")).toHaveTextContent("DVR window30 min");
    expect(screen.getByText("On (Spanish)")).toBeVisible();
    expect(screen.queryByRole("form", { name: "Live stream settings" })).not.toBeInTheDocument();
  });

  test("resets the key after confirmation and shows the new one once", async () => {
    const api = fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await user.click(await screen.findByRole("button", { name: "Reset key" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Reset the stream key?" });
    await user.click(within(confirm).getByRole("button", { name: "Reset key" }));

    const reveal = await screen.findByRole("alertdialog", { name: "Your new stream key" });
    expect(within(reveal).getByLabelText("Stream key")).toHaveValue(`${ID}?pass=${NEW_KEY}`);
    expect(within(reveal).getByText(/only time the stream key is shown/)).toBeVisible();
    expect(api.requestsTo("POST", `${ITEM}/reset-stream-key`)).toHaveLength(1);

    await user.click(within(reveal).getByRole("button", { name: "I have saved it" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(document.body).not.toHaveTextContent(NEW_KEY);
  });

  test("leaves the key alone when the reset is cancelled", async () => {
    const api = fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await user.click(await screen.findByRole("button", { name: "Reset key" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Reset the stream key?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${ITEM}/reset-stream-key`)).toHaveLength(0);
  });

  test("shows the health of a live stream: bitrate, frame rate, resolution and keyframes", async () => {
    fakeStreamServer({ status: "active" });
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await healthCell("Video bitrate")).toHaveTextContent("Video bitrate6.0Mb/s");
    expect(await healthCell("Frame rate")).toHaveTextContent("Frame rate30fps");
    expect(await healthCell("Resolution")).toHaveTextContent("Resolution1920×1080");
    expect(await healthCell("Keyframes")).toHaveTextContent("Keyframes2.0s");
    expect(await healthCell("Frames in error")).toHaveTextContent("Frames in error0");
    expect(screen.getByText("Healthy")).toBeVisible();
    expect(screen.getByText(/Measured \d+ s ago/)).toBeVisible();
    expect(screen.queryByText(/keyframe interval to 2 s/)).not.toBeInTheDocument();
  });

  test("lists the bitrate history and names its dip", async () => {
    const api = fakeStreamServer({ status: "active" });
    const bitrateHistory = [6000, 6100, 4000, 6000].map((kbps, index) => ({
      at: `2026-12-09T14:00:${String(index)}0.000Z`,
      kbps,
    }));
    api.on("GET", `${ITEM}/health`, reply({ status: "active", ...MEASURED, bitrateHistory }));
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    const history = within(await screen.findByRole("list", { name: "Bitrate over the last 10 minutes" }));
    expect(history.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText(/Dip at .* · 4\.0 Mb\/s/)).toBeVisible();
  });

  test("warns about a keyframe interval that is not 2 s, and waits for the first sample", async () => {
    const api = fakeStreamServer({ status: "active" });
    api.on(
      "GET",
      `${ITEM}/health`,
      reply({ status: "active", ...MEASURED, health: { ...HEALTH, keyframeIntervalSeconds: 5 } }),
    );
    const { queryClient } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText(/Set the encoder's keyframe interval to 2 s/)).toBeVisible();

    api.on("GET", `${ITEM}/health`, reply({ status: "active", ...MEASURED, health: null }));
    await queryClient.refetchQueries();
    expect(await screen.findByText("Measuring the encoder's stream…")).toBeVisible();
  });

  test("asks for no health while the stream is idle, and says what it waits for", async () => {
    const api = fakeStreamServer();
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText(/show here while the encoder is connected/)).toBeVisible();
    expect(screen.getByText("Waiting for your encoder")).toBeVisible();
    expect(api.requestsTo("GET", `${ITEM}/health`)).toHaveLength(0);
    expect(screen.queryByTestId("player")).not.toBeInTheDocument();
  });

  test("says the session just ended", async () => {
    fakeStreamServer({
      sessionCount: 1,
      lastSession: session({ endedAt: new Date(Date.now() - 60_000), startedAt: new Date(Date.now() - 120_000) }),
    });
    await renderInApp(<LiveStreamPage liveStreamId={ID} />, { paths: ROUTES });

    expect(await screen.findByText("The session ended")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open the recording" })).toHaveAttribute("href", "/videos/vid_recording");
  });

  test("shows who is watching a live stream", async () => {
    fakeStreamServer({ status: "active", viewers: 214 });
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText("214 watching")).toBeVisible();
  });

  test("previews a private stream with a playback token", async () => {
    fakeStreamServer({ status: "active" });
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);
    const signed = await screen.findByTestId("player");
    expect(signed).toHaveAttribute("data-playback-id", "pb_townhall");
    expect(signed).toHaveAttribute("data-token", "jwt.preview");
  });

  test("previews a public stream by its playback ID alone", async () => {
    const api = fakeStreamServer({ status: "active", visibility: "public", playbackPolicy: "public" });
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    const player = await screen.findByTestId("player");
    expect(player).toHaveAttribute("data-token", "");
    expect(api.requestsTo("POST", `${ITEM}/playback-token`)).toHaveLength(0);
  });

  test("lists the sessions, linking each recording to its video", async () => {
    fakeStreamServer({ status: "active", sessionCount: 3 }, [
      session({
        id: "lss_now",
        startedAt: new Date("2026-12-09T09:00:00Z"),
        endedAt: null,
        endReason: null,
        recordingVideoId: null,
      }),
      session(),
      session({
        id: "lss_failed",
        endReason: "error",
        endMessage: "No live worker started the stream in time",
        recordingVideoId: null,
        peakViewers: null,
      }),
    ]);
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />, { paths: ROUTES });
    await openTab(user, /Sessions/);

    const current = within(await screen.findByRole("row", { name: /Live now/ }));
    expect(current.getByText("After the session")).toBeVisible();
    const recorded = within(screen.getByRole("row", { name: /Encoder left/ }));
    expect(recorded.getByText("45:30")).toBeVisible();
    expect(recorded.getByText("188")).toBeVisible();
    expect(recorded.getByRole("link", { name: "Watch recording" })).toHaveAttribute("href", "/videos/vid_recording");
    const failed = within(screen.getByRole("row", { name: /Failed/ }));
    expect(failed.getByText("Failed: No live worker started the stream in time")).toBeVisible();
    expect(failed.getByText("Not available yet")).toBeVisible();
    // Three sessions fill no page, so there is nothing older to ask for.
    expect(screen.queryByRole("button", { name: "Show older sessions" })).toBeNull();
  });

  test("shows older sessions on request, up to what the API returns at once", async () => {
    const page = Array.from({ length: 20 }, (_item, index) => session({ id: `lss_${String(index)}` }));
    const api = fakeStreamServer({ status: "idle" }, page);
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />, { paths: ROUTES });
    await openTab(user, /Sessions/);

    await user.click(await screen.findByRole("button", { name: "Show older sessions" }));

    await waitFor(() => {
      const limits = api.requestsTo("GET", `${ITEM}/sessions`).map((request) => request.query.get("limit"));
      expect(limits).toEqual(expect.arrayContaining(["20", "100"]));
    });
    // The stream went live only those 20 times, so the button goes away.
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Show older sessions" })).toBeNull();
    });
    expect(screen.getAllByRole("link", { name: "Watch recording" })).toHaveLength(20);
  });

  test("says when the stream has no sessions yet", async () => {
    fakeStreamServer();
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText(/No sessions yet/)).toBeVisible();
  });

  test("ends a live session now after confirmation", async () => {
    const api = fakeStreamServer({ status: "active" });
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await chooseAction(user, "End now");
    const confirm = await screen.findByRole("alertdialog", { name: "End the session now?" });
    await user.click(within(confirm).getByRole("button", { name: "End now" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${ITEM}/complete`)).toHaveLength(1);
    });
    expect((await screen.findAllByText("Idle")).length).toBeGreaterThan(0);
  });

  test("disables a stream after confirmation, then enables it again", async () => {
    const api = fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await chooseAction(user, "Disable");
    const confirm = await screen.findByRole("alertdialog", { name: "Disable this live stream?" });
    await user.click(within(confirm).getByRole("button", { name: "Disable" }));

    expect(await screen.findByText("This stream is disabled")).toBeVisible();
    expect(api.requestsTo("POST", `${ITEM}/disable`)).toHaveLength(1);

    await chooseAction(user, "Enable");
    expect(await screen.findByText("Waiting for your encoder")).toBeVisible();
    expect(api.requestsTo("POST", `${ITEM}/enable`)).toHaveLength(1);
  });

  test("deletes a stream after confirmation and goes back to the list", async () => {
    const api = fakeStreamServer();
    const { user, router } = await renderInApp(<LiveStreamPage liveStreamId={ID} />, { paths: ROUTES });

    await chooseAction(user, "Delete");
    const confirm = await screen.findByRole("alertdialog", { name: "Delete this live stream?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete live stream" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/live/streams");
    });
    expect(api.requestsTo("DELETE", ITEM)).toHaveLength(1);
  });

  test("shows members the stream without the actions only managers may take", async () => {
    fakeStreamServer({ status: "active" });
    await renderInApp(<LiveStreamPage liveStreamId={ID} />, { role: "member" });

    expect(await screen.findByRole("heading", { name: "Town hall" })).toBeVisible();
    expect(await healthCell("Frame rate")).toHaveTextContent("30fps");
    for (const name of ["Stream actions", "Reset key", "Add target"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.getByText(/Ask an owner or admin to reset it/)).toBeVisible();
  });

  test("says when the stream does not exist", async () => {
    installFakeApi().on("GET", ITEM, failure(404, "Not found"));
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText("Live stream not found")).toBeVisible();
  });
});
