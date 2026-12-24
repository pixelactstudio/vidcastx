// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BroadcastPage } from "#app/features/live-streams/components/broadcast-page";
import { deferred } from "#app/test/deferred";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { liveStream } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

/**
 * WebRTC is not in jsdom: the WHIP client is replaced by a fake that records what it was asked to
 * publish, and the camera by a fake stream. The real client is covered by `whip.test.ts` and, end to
 * end with Chromium's fake camera, by the system suite.
 */
const whip = vi.hoisted(() => ({
  publish: vi.fn(),
  stop: vi.fn(),
}));

vi.mock("#app/features/live-streams/lib/whip", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  publishWhip: whip.publish,
}));

const ID = "ls_V1StGXR8Z5jdHi6BmyT2a";
const ITEM = `/api/v1/live-streams/${ID}`;
const PATHS = ["/live/$liveStreamId", "/live/streams"];
const TARGET = {
  token: "jwt.publish",
  expiresAt: "2026-12-09T14:05:00.000Z",
  whipUrl: `http://live.example.test:8889/live/${ID}/whip`,
  iceServers: [{ urls: ["turn:turn.example.test:3478"], username: "1:ls", credential: "secret" }],
};

function fakeMediaStream() {
  const track = {
    kind: "video",
    label: "Fake camera",
    enabled: true,
    stop: vi.fn(),
    getSettings: () => ({ width: 1280, height: 720, frameRate: 30 }),
    addEventListener: vi.fn(),
  };
  return { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [], track };
}

function fakePeerConnection() {
  const target = new EventTarget();
  return Object.assign(target, { connectionState: "connected", getSenders: () => [] });
}

const getUserMedia = vi.fn();

beforeEach(() => {
  whip.publish.mockReset();
  whip.stop.mockReset();
  getUserMedia.mockReset();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia, getDisplayMedia: vi.fn(), enumerateDevices: () => Promise.resolve([]) },
  });
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "mediaDevices");
});

/** The stream, and the upload speed test the page runs while it gets ready. */
function fakeBroadcastServer(overrides: Parameters<typeof liveStream>[0] = {}) {
  return installFakeApi()
    .on("GET", ITEM, reply(liveStream(overrides)))
    .on("POST", `${ITEM}/upload-test`, reply({ bytes: 1_048_576 }));
}

describe("Broadcast page", () => {
  test("previews the camera, goes live with a fresh publish token, and stops", async () => {
    const media = fakeMediaStream();
    getUserMedia.mockResolvedValue(media);
    whip.publish.mockResolvedValue({ peerConnection: fakePeerConnection(), sessionUrl: "x", stop: whip.stop });
    const api = fakeBroadcastServer().on("POST", `${ITEM}/publish-token`, reply(TARGET));
    const { user } = await renderInApp(<BroadcastPage liveStreamId={ID} />, { paths: PATHS });

    expect(await screen.findByRole("heading", { name: "Go live from the browser" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Go live" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Use camera" }));
    expect(await screen.findByLabelText("Your camera or screen")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Previewing. Nothing is sent until you go live.");
    expect(api.requestsTo("POST", `${ITEM}/publish-token`)).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Go live" }));
    expect(await screen.findByText("You are broadcasting.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the stream page" })).toHaveAttribute("href", `/live/${ID}`);
    expect(api.requestsTo("POST", `${ITEM}/publish-token`)).toHaveLength(1);
    expect(whip.publish).toHaveBeenCalledWith(media, {
      whipUrl: TARGET.whipUrl,
      token: TARGET.token,
      iceServers: TARGET.iceServers,
      maxVideoBitrate: 2_500_000,
    });
    const checks = within(screen.getByRole("list", { name: "Ready to go live" }));
    expect(checks.getByText(/^Fake camera · 1280×720/)).toBeVisible();
    expect(await checks.findByText(/Mb\/s · .*for 720p/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Stop broadcasting" }));
    expect(whip.stop).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "Go live" })).toBeEnabled();
  });

  test("asks before leaving the page ends the broadcast", async () => {
    getUserMedia.mockResolvedValue(fakeMediaStream());
    whip.publish.mockResolvedValue({ peerConnection: fakePeerConnection(), sessionUrl: "x", stop: whip.stop });
    fakeBroadcastServer().on("POST", `${ITEM}/publish-token`, reply(TARGET));
    // At its own address: the router asks nothing when it leaves one that no route has.
    const { user, router } = await renderInApp(<BroadcastPage liveStreamId={ID} />, {
      url: `/live/${ID}/broadcast`,
      paths: [...PATHS, "/live/$liveStreamId/broadcast"],
    });
    await user.click(await screen.findByRole("button", { name: "Use camera" }));
    await user.click(await screen.findByRole("button", { name: "Go live" }));

    // The stream's page opens beside this one.
    expect(await screen.findByRole("link", { name: "Open the stream page" })).toHaveAttribute("target", "_blank");
    await user.click(screen.getByRole("link", { name: "Live streams" }));
    const question = within(await screen.findByRole("alertdialog", { name: "Stop broadcasting?" }));
    expect(router.state.location.pathname).toBe(`/live/${ID}/broadcast`);
    await user.click(question.getByRole("button", { name: "Keep broadcasting" }));
    expect(whip.stop).not.toHaveBeenCalled();
    expect(screen.getByText("You are broadcasting.")).toBeInTheDocument();
  });

  test("does not go live after it was stopped while connecting", async () => {
    getUserMedia.mockResolvedValue(fakeMediaStream());
    const session = deferred<unknown>();
    whip.publish.mockReturnValue(session.promise);
    fakeBroadcastServer().on("POST", `${ITEM}/publish-token`, reply(TARGET));
    const { user } = await renderInApp(<BroadcastPage liveStreamId={ID} />, { paths: PATHS });
    await user.click(await screen.findByRole("button", { name: "Use camera" }));
    await user.click(await screen.findByRole("button", { name: "Go live" }));
    await waitFor(() => {
      expect(whip.publish).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole("button", { name: "Stop broadcasting" }));
    session.resolve({ peerConnection: fakePeerConnection(), sessionUrl: "x", stop: whip.stop });

    await waitFor(() => {
      expect(whip.stop).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole("status")).toHaveAttribute("data-broadcast-phase", "ready");
  });

  test("does not go live after the page was left while connecting", async () => {
    getUserMedia.mockResolvedValue(fakeMediaStream());
    const session = deferred<unknown>();
    whip.publish.mockReturnValue(session.promise);
    fakeBroadcastServer().on("POST", `${ITEM}/publish-token`, reply(TARGET));
    const { user } = await renderInApp(<BroadcastPage liveStreamId={ID} />, { paths: PATHS });
    await user.click(await screen.findByRole("button", { name: "Use camera" }));
    await user.click(await screen.findByRole("button", { name: "Go live" }));
    await waitFor(() => {
      expect(whip.publish).toHaveBeenCalledTimes(1);
    });

    cleanup();
    session.resolve({ peerConnection: fakePeerConnection(), sessionUrl: "x", stop: whip.stop });

    await waitFor(() => {
      expect(whip.stop).toHaveBeenCalledTimes(1);
    });
  });

  test("explains a refused camera", async () => {
    getUserMedia.mockRejectedValue(new DOMException("Permission denied", "NotAllowedError"));
    fakeBroadcastServer();
    const { user } = await renderInApp(<BroadcastPage liveStreamId={ID} />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Use camera" }));

    expect(await screen.findByText(/not allowed to use the camera/)).toBeVisible();
    expect(screen.getByText("The browser said no.")).toBeVisible();
    expect(whip.publish).not.toHaveBeenCalled();
  });

  test("shows why the API refused the token", async () => {
    getUserMedia.mockResolvedValue(fakeMediaStream());
    fakeBroadcastServer().on("POST", `${ITEM}/publish-token`, failure(409, "The live stream is disabled"));
    const { user } = await renderInApp(<BroadcastPage liveStreamId={ID} />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Use camera" }));
    await user.click(await screen.findByRole("button", { name: "Go live" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveAttribute("data-broadcast-phase", "failed");
    });
    expect(screen.getAllByText("The live stream is disabled").length).toBeGreaterThan(0);
    expect(whip.publish).not.toHaveBeenCalled();
  });

  test("is not offered for a passthrough stream, which its settings can change", async () => {
    installFakeApi().on("GET", ITEM, reply(liveStream({ mode: "passthrough" })));
    await renderInApp(<BroadcastPage liveStreamId={ID} />, { paths: PATHS });

    expect(await screen.findByText("This stream can't go live from the browser")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open settings" })).toHaveAttribute("href", `/live/${ID}?tab=settings`);
    expect(screen.queryByRole("button", { name: "Go live" })).not.toBeInTheDocument();
  });

  test("offers to enable a disabled stream", async () => {
    installFakeApi().on("GET", ITEM, reply(liveStream({ status: "disabled" })));
    await renderInApp(<BroadcastPage liveStreamId={ID} />, { paths: PATHS });

    expect(await screen.findByText("This stream is disabled")).toBeVisible();
    expect(screen.getByRole("button", { name: "Enable" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Go live" })).not.toBeInTheDocument();
  });

  test("is for owners and admins only", async () => {
    installFakeApi().on("GET", ITEM, reply(liveStream()));
    await renderInApp(<BroadcastPage liveStreamId={ID} />, { role: "member", paths: PATHS });

    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Use camera" })).not.toBeInTheDocument();
  });
});
