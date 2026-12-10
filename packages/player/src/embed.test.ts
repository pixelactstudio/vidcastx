import { describe, expect, it } from "vitest";

import type { EmbedFrame } from "./embed";
import { VidcastxEmbed } from "./embed";

const ORIGIN = "https://videos.example.com";

/** An iframe stand-in that records what the helper posts to it. */
function fakeFrame() {
  const posted: { message: unknown; origin: string }[] = [];
  const loads = new EventTarget();
  const frame: EmbedFrame = {
    src: `${ORIGIN}/embed/pb_abc`,
    contentWindow: {
      postMessage: (message, origin) => {
        posted.push({ message, origin });
      },
    },
    addEventListener: (type, listener) => {
      loads.addEventListener(type, listener);
    },
    removeEventListener: (type, listener) => {
      loads.removeEventListener(type, listener);
    },
  };
  return { frame, posted, load: () => loads.dispatchEvent(new Event("load")) };
}

function fromEmbed(host: EventTarget, event: string, data: Record<string, unknown> = {}, origin = ORIGIN) {
  host.dispatchEvent(new MessageEvent("message", { origin, data: { source: "vidcastx", version: 1, event, data } }));
}

describe("VidcastxEmbed", () => {
  it("asks the embed for its state at once, to the embed's origin only", () => {
    const { frame, posted } = fakeFrame();
    new VidcastxEmbed(frame, { host: new EventTarget() });
    expect(posted).toEqual([{ message: { source: "vidcastx", command: "getState" }, origin: ORIGIN }]);
  });

  it("holds commands until the embed is ready, then sends them in order", () => {
    const host = new EventTarget();
    const { frame, posted } = fakeFrame();
    const embed = new VidcastxEmbed(frame, { host });
    embed.seek(42);
    embed.play();
    expect(posted).toHaveLength(1);

    fromEmbed(host, "ready", { paused: true });
    expect(posted.slice(1).map((entry) => entry.message)).toEqual([
      { source: "vidcastx", command: "seek", value: 42 },
      { source: "vidcastx", command: "play" },
    ]);
  });

  it("passes events to their listeners, and stops when asked", () => {
    const host = new EventTarget();
    const { frame } = fakeFrame();
    const embed = new VidcastxEmbed(frame, { host });
    const seen: unknown[] = [];
    const stop = embed.on("progress", (data) => seen.push(data.percent));
    fromEmbed(host, "progress", { percent: 25, nested: { ignored: true } });
    stop();
    fromEmbed(host, "progress", { percent: 50 });
    expect(seen).toEqual([25]);
  });

  it("ignores messages from other origins and other senders", () => {
    const host = new EventTarget();
    const { frame } = fakeFrame();
    const embed = new VidcastxEmbed(frame, { host });
    const seen: unknown[] = [];
    embed.on("play", () => seen.push("play"));
    fromEmbed(host, "play", {}, "https://evil.example");
    host.dispatchEvent(new MessageEvent("message", { origin: ORIGIN, data: { source: "other", event: "play" } }));
    expect(seen).toEqual([]);
  });

  it("resolves getState with the embed's answer", async () => {
    const host = new EventTarget();
    const { frame } = fakeFrame();
    const embed = new VidcastxEmbed(frame, { host });
    fromEmbed(host, "ready");
    const state = embed.getState();
    fromEmbed(host, "state", { currentTime: 12.5, paused: false });
    await expect(state).resolves.toEqual({ currentTime: 12.5, paused: false });
  });

  it("clamps volume and speed to what the embed accepts", () => {
    const host = new EventTarget();
    const { frame, posted } = fakeFrame();
    const embed = new VidcastxEmbed(frame, { host });
    fromEmbed(host, "ready");
    embed.setVolume(3);
    embed.setPlaybackRate(10);
    expect(posted.slice(-2).map((entry) => entry.message)).toEqual([
      { source: "vidcastx", command: "setVolume", value: 1 },
      { source: "vidcastx", command: "setPlaybackRate", value: 4 },
    ]);
  });

  it("waits for ready again after the frame loads a new page", () => {
    const host = new EventTarget();
    const { frame, posted, load } = fakeFrame();
    const embed = new VidcastxEmbed(frame, { host });
    fromEmbed(host, "ready");
    load();
    embed.pause();
    expect(posted.at(-1)?.message).toEqual({ source: "vidcastx", command: "getState" });
    fromEmbed(host, "ready");
    expect(posted.at(-1)?.message).toEqual({ source: "vidcastx", command: "pause" });
  });
});
