// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { LiveSession, LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStreamPage } from "#app/features/live-streams/components/live-stream-page";
import { deferred } from "#app/test/deferred";
import { failure, installFakeApi, reply, type FakeReply } from "#app/test/fake-api";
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
const ROUTES = ["/live/streams", "/videos/$videoId", "/live/$liveStreamId/broadcast"];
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

async function openTab(user: User, name: string) {
  await user.click(await screen.findByRole("tab", { name }));
}

/** The head's actions stand again under the player for a phone; both are in the document here. */
async function pressAction(user: User, name: string) {
  const [button] = await screen.findAllByRole("button", { name });
  if (!button) throw new Error(`No button ${name}`);
  await user.click(button);
}

async function chooseAction(user: User, name: RegExp) {
  await pressAction(user, "Stream actions");
  await user.click(await screen.findByRole("menuitem", { name }));
}

/** The health card's reading under `label`, as one string. */
async function healthCell(label: string) {
  return (await screen.findByText(label)).closest("div");
}

describe("Live stream page", () => {
  test("opens an idle stream on how to connect, with the key masked and OBS settings to copy", async () => {
    fakeStreamServer();
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByRole("heading", { name: "Town hall" })).toBeVisible();
    expect(screen.getByLabelText("Server (RTMP)")).toHaveValue("rtmp://live.example.test:1935/live");
    expect(screen.getByLabelText("Server (SRT)")).toHaveValue("srt://live.example.test:8890");
    expect(screen.getByLabelText("Stream key")).toHaveValue("••••••••••••••••••••••••");
    expect(screen.getByText(/shown only when the stream is created and when the key is reset/)).toBeVisible();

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

  test("edits the settings in a dialog, sending only what changed", async () => {
    const api = fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await openTab(user, "Settings");
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const form = await screen.findByRole("form", { name: "Live stream settings" });
    expect(within(form).getByLabelText("Name")).toHaveValue("Town hall");
    await user.type(within(form).getByLabelText("Name"), " live");
    await user.click(within(form).getByRole("button", { name: /^Delivery/ }));
    await user.click(within(form).getByRole("radio", { name: /^Low/ }));
    await user.click(within(form).getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", ITEM).map((request) => request.body)).toEqual([
        { name: "Town hall live", latency: "low" },
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(await screen.findByRole("heading", { name: "Town hall live" })).toBeVisible();
  });

  test("lets a stream give up a DVR window the server no longer allows", async () => {
    const api = fakeStreamServer({ dvrWindowSeconds: 1800 }).on(
      "GET",
      "/api/v1/live-streams/limits",
      reply({ dvrMaxSeconds: 0 }),
    );
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await openTab(user, "Settings");
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const form = within(await screen.findByRole("form", { name: "Live stream settings" }));
    await user.click(form.getByRole("button", { name: "Save settings" }));

    // The refused section opens by itself, on the field that has to change.
    expect(await form.findByText("DVR is off on this server: use 0")).toBeVisible();
    expect(api.requestsTo("PATCH", ITEM)).toHaveLength(0);
    await user.clear(form.getByLabelText("DVR window"));
    await user.type(form.getByLabelText("DVR window"), "0");
    await user.click(form.getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", ITEM).map((request) => request.body)).toEqual([{ dvrWindowSeconds: 0 }]);
    });
  });

  test("shows members the settings without an editor", async () => {
    fakeStreamServer({ liveCaptions: true, liveCaptionsLanguage: "es", dvrWindowSeconds: 1800 });
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />, { role: "member" });

    await openTab(user, "Settings");

    expect((await screen.findByText("DVR window")).closest("div")).toHaveTextContent("DVR window30 min");
    expect(screen.getByText("On (Spanish)")).toBeVisible();
    expect(screen.getByLabelText("Playback ID")).toHaveValue("pb_townhall");
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  test("resets the key after confirmation and shows the new one once", async () => {
    const api = fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await user.click(await screen.findByRole("button", { name: "Reset key" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Reset the stream key?" });
    await user.click(within(confirm).getByRole("button", { name: "Reset key" }));

    const reveal = await screen.findByRole("alertdialog", { name: "Your new stream key" });
    expect(within(reveal).getByLabelText("Stream key")).toHaveValue(`${ID}?pass=${NEW_KEY}`);
    expect(within(reveal).getByText("You see the stream key only now")).toBeVisible();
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
    const api = fakeStreamServer({ status: "active" });
    api.on("GET", `${ITEM}/health`, reply({ status: "active", ...MEASURED, framesInError: 3 }));
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await healthCell("Bitrate")).toHaveTextContent("Bitrate5,980 kbps");
    expect(await healthCell("Frame rate")).toHaveTextContent("Frame rate30 fps");
    expect(await healthCell("Resolution")).toHaveTextContent("Resolution1920×1080");
    expect(await healthCell("Keyframe interval")).toHaveTextContent("Keyframe interval2.00 s");
    expect(await healthCell("Frames in error")).toHaveTextContent("Frames in error3");
    expect(screen.getByText("Healthy")).toBeVisible();
    expect(screen.getByText(/Measured \d+ s ago/)).toBeVisible();
    expect(screen.queryByText(/Keyframes are too/)).not.toBeInTheDocument();
  });

  test("keeps saying health is unavailable while it asks again", async () => {
    const api = fakeStreamServer({ status: "active" });
    api.on("GET", `${ITEM}/health`, failure(500, "Internal server error"));
    const { queryClient } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);
    expect(await screen.findByText(/Health is unavailable right now/)).toBeVisible();

    const answer = deferred<FakeReply>();
    api.on("GET", `${ITEM}/health`, () => answer.promise);
    void queryClient.refetchQueries({ predicate: (query) => query.queryKey.includes("health") });
    await waitFor(() => {
      expect(api.requestsTo("GET", `${ITEM}/health`)).toHaveLength(2);
    });

    expect(screen.getByText(/Health is unavailable right now/)).toBeVisible();
    answer.resolve(reply({ status: "active", ...MEASURED }));
    expect(await healthCell("Bitrate")).toHaveTextContent("Bitrate5,980 kbps");
  });

  test("lists the bitrate history and names its dip", async () => {
    const api = fakeStreamServer({ status: "active" });
    const bitrateHistory = [6000, 6100, 4000, 6000].map((kbps, index) => ({
      at: `2026-12-09T14:00:${String(index)}0.000Z`,
      kbps,
    }));
    api.on("GET", `${ITEM}/health`, reply({ status: "active", ...MEASURED, bitrateHistory }));
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await user.click(await screen.findByRole("button", { name: "Bitrate, last 10 minutes" }));

    const history = within(await screen.findByRole("list", { name: "Bitrate over the last 10 minutes" }));
    expect(history.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText(/Dip at .* · 4\.0 Mb\/s/)).toBeVisible();
  });

  test("says what to change for a keyframe interval that is not 2 s, and waits for the first sample", async () => {
    const api = fakeStreamServer({ status: "active" });
    api.on(
      "GET",
      `${ITEM}/health`,
      reply({ status: "active", ...MEASURED, health: { ...HEALTH, keyframeIntervalSeconds: 5 } }),
    );
    const { queryClient } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText("Keyframes are too far apart")).toBeVisible();
    expect(screen.getByText("1 warning")).toBeVisible();

    api.on("GET", `${ITEM}/health`, reply({ status: "active", ...MEASURED, health: null }));
    await queryClient.refetchQueries();
    expect(await screen.findByText("Measuring the encoder's stream…")).toBeVisible();
  });

  test("keeps the last numbers while the encoder is gone", async () => {
    fakeStreamServer({ status: "disconnected" });
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText("The last numbers before the encoder dropped.")).toBeVisible();
    expect(screen.getByText("No signal")).toBeVisible();
    expect(screen.getByText("The encoder dropped")).toBeVisible();
    expect(screen.getByText(/The session stays open for 60 seconds/)).toBeVisible();
  });

  test("asks for no health while the stream is idle, and says what it waits for", async () => {
    const api = fakeStreamServer();
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText(/No encoder is connected/)).toBeVisible();
    expect(screen.getByText("What viewers see. It starts by itself when the stream goes live.")).toBeVisible();
    expect(screen.getByText("Never live yet")).toBeVisible();
    expect(api.requestsTo("GET", `${ITEM}/health`)).toHaveLength(0);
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
        recordingStatus: "none",
      }),
      session(),
      session({
        id: "lss_failed",
        endReason: "error",
        endMessage: "No live worker started the stream in time",
        recordingVideoId: null,
        recordingStatus: "failed",
        peakViewers: null,
      }),
    ]);
    await renderInApp(<LiveStreamPage liveStreamId={ID} />, { paths: ROUTES });
    const table = within(await screen.findByRole("table", { name: "Sessions" }));

    const current = within(table.getByRole("row", { name: /Live now/ }));
    expect(current.getByText("After the session")).toBeVisible();
    const recorded = within(table.getByRole("row", { name: /Encoder left/ }));
    expect(recorded.getByText("45:30")).toBeVisible();
    expect(recorded.getByText("188")).toBeVisible();
    expect(recorded.getByRole("link", { name: "Watch" })).toHaveAttribute("href", "/videos/vid_recording");
    const failed = within(table.getByRole("row", { name: /Failed/ }));
    expect(failed.getByText("No live worker started the stream in time")).toBeVisible();
    expect(failed.getByText("No recording")).toBeVisible();
    // Three sessions fill no page, so there is nothing older to ask for.
    expect(screen.queryByRole("button", { name: "Show older sessions" })).toBeNull();
  });

  test("shows older sessions on request, up to what the API returns at once", async () => {
    const page = Array.from({ length: 20 }, (_item, index) => session({ id: `lss_${String(index)}` }));
    const api = fakeStreamServer({ status: "idle" }, page);
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />, { paths: ROUTES });
    await openTab(user, "Sessions");

    await user.click(await screen.findByRole("button", { name: "Show older sessions" }));

    await waitFor(() => {
      const limits = api.requestsTo("GET", `${ITEM}/sessions`).map((request) => request.query.get("limit"));
      expect(limits).toEqual(expect.arrayContaining(["20", "100"]));
    });
    // The stream went live only those 20 times, so the button goes away.
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Show older sessions" })).toBeNull();
    });
    const table = within(screen.getByRole("table", { name: "Sessions" }));
    expect(table.getAllByRole("link", { name: "Watch" })).toHaveLength(20);
  });

  test("says when the stream has no sessions yet", async () => {
    fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);
    await openTab(user, "Sessions");

    expect(await screen.findByText("No sessions yet")).toBeVisible();
  });

  test("ends a live stream after confirmation", async () => {
    const api = fakeStreamServer({ status: "active" });
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await pressAction(user, "End stream");
    const confirm = await screen.findByRole("alertdialog", { name: "End the stream now?" });
    await user.click(within(confirm).getByRole("button", { name: "End stream" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${ITEM}/complete`)).toHaveLength(1);
    });
    expect((await screen.findAllByText("Idle")).length).toBeGreaterThan(0);
  });

  test("disables a stream after confirmation, then enables it again", async () => {
    const api = fakeStreamServer();
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    await chooseAction(user, /^Disable/);
    const confirm = await screen.findByRole("alertdialog", { name: "Disable this live stream?" });
    await user.click(within(confirm).getByRole("button", { name: "Disable" }));

    expect(await screen.findByText("This live stream is disabled")).toBeVisible();
    expect(api.requestsTo("POST", `${ITEM}/disable`)).toHaveLength(1);

    await pressAction(user, "Enable");
    await waitFor(() => {
      expect(screen.queryByText("This live stream is disabled")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${ITEM}/enable`)).toHaveLength(1);
  });

  test("deletes a stream after confirmation and goes back to the list", async () => {
    const api = fakeStreamServer();
    const { user, router } = await renderInApp(<LiveStreamPage liveStreamId={ID} />, { paths: ROUTES });

    await chooseAction(user, /^Delete/);
    const confirm = await screen.findByRole("alertdialog", { name: "Delete “Town hall”?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete live stream" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/live/streams");
    });
    expect(api.requestsTo("DELETE", ITEM)).toHaveLength(1);
  });

  test("shows members the stream without the actions only managers may take", async () => {
    fakeStreamServer({ status: "active" });
    const { user } = await renderInApp(<LiveStreamPage liveStreamId={ID} />, { role: "member" });

    expect(await screen.findByRole("heading", { name: "Town hall" })).toBeVisible();
    expect(await healthCell("Frame rate")).toHaveTextContent("30 fps");
    expect(screen.queryByRole("button", { name: "End stream" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add target" })).not.toBeInTheDocument();
    await openTab(user, "Connect");
    expect(screen.queryByRole("button", { name: "Reset key" })).not.toBeInTheDocument();
    expect(screen.getByText(/Ask an owner or admin to reset it/)).toBeVisible();
    await pressAction(user, "Stream actions");
    expect(await screen.findByRole("menuitem", { name: "Open the watch page" })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
  });

  test("says when the stream does not exist", async () => {
    installFakeApi()
      .on("GET", ITEM, failure(404, "Not found"))
      .on("GET", "/api/v1/live-streams/limits", reply({ dvrMaxSeconds: 14_400 }));
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText("Live stream not found")).toBeVisible();
  });

  test("says live streaming is off when the whole of it answers 404", async () => {
    installFakeApi()
      .on("GET", ITEM, failure(404, "Not found"))
      .on("GET", "/api/v1/live-streams/limits", failure(404, "Not found"));
    await renderInApp(<LiveStreamPage liveStreamId={ID} />);

    expect(await screen.findByText("Live streaming is off")).toBeVisible();
  });
});
