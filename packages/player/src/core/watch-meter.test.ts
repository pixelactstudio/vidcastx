import { describe, expect, it, vi } from "vitest";

import { createWatchMeter, referrerHost, WATCH_REPORT_SECONDS, watchUrl } from "./watch-meter";

const WATCH_URL = "https://api.example.com/api/v1/playback/pb_abc/watch?token=t";

function fakeFetch() {
  return vi.fn<typeof fetch>(async () => {
    await Promise.resolve();
    return Response.json({ counted: true });
  });
}

/** The bodies the meter sent, in order. */
function bodies(fetch: ReturnType<typeof fakeFetch>) {
  return fetch.mock.calls.map(([, init]) => init?.body);
}

/** A report as the meter writes it: the keys in this order. */
function sent(report: {
  seconds: number;
  position: number;
  duration?: number;
  ended?: true;
  referrer?: string;
}): string {
  const { seconds, position, duration, ended, referrer } = report;
  return JSON.stringify({ viewerId: "viewer-123456", seconds, position, duration, ended, referrer });
}

/** Plays from `from` to `to` in quarter-second timeupdates, as browsers fire them. */
function play(meter: ReturnType<typeof createWatchMeter>, from: number, to: number, duration = 120) {
  for (let time = from; time <= to; time += 0.25) meter.progressed(time, duration);
}

describe("watchUrl", () => {
  it("sits next to the views route and keeps the token", () => {
    expect(watchUrl("https://api.example.com/api/v1/playback/pb_abc/views?token=t")).toBe(WATCH_URL);
  });
});

describe("referrerHost", () => {
  it("keeps the host name of an http(s) referrer only", () => {
    expect(referrerHost("https://blog.example.com/post/1?utm=x")).toBe("blog.example.com");
    expect(referrerHost("")).toBeNull();
    expect(referrerHost(undefined)).toBeNull();
    expect(referrerHost("android-app://com.example")).toBeNull();
    expect(referrerHost("not a url")).toBeNull();
  });
});

describe("createWatchMeter (MKT-01)", () => {
  it("reports every 15 played seconds, with the playhead, the length and the referrer", () => {
    const fetch = fakeFetch();
    const meter = createWatchMeter({
      url: WATCH_URL,
      viewerId: () => "viewer-123456",
      referrer: "https://blog.example.com/post",
      fetch,
    });
    play(meter, 0, WATCH_REPORT_SECONDS + 1);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe(WATCH_URL);
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ method: "POST", keepalive: true, credentials: "omit" });
    expect(bodies(fetch)).toEqual([sent({ seconds: 15, position: 15, duration: 120, referrer: "blog.example.com" })]);
  });

  it("does not count seeks, and sends the rest on pause", () => {
    const fetch = fakeFetch();
    const meter = createWatchMeter({ url: WATCH_URL, viewerId: () => "viewer-123456", fetch });
    play(meter, 0, 5);
    play(meter, 60, 64);
    meter.flush();

    expect(bodies(fetch)).toEqual([sent({ seconds: 9, position: 64, duration: 120 })]);
  });

  it("marks the end once and sends nothing when nothing was played", () => {
    const fetch = fakeFetch();
    const meter = createWatchMeter({ url: WATCH_URL, viewerId: () => "viewer-123456", fetch });
    meter.flush();
    expect(fetch).not.toHaveBeenCalled();

    play(meter, 110, 120);
    meter.flush(true);
    meter.flush(true);
    expect(bodies(fetch)).toEqual([sent({ seconds: 10, position: 120, duration: 120, ended: true })]);
  });

  it("logs a failed report and keeps going", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing = vi.fn<typeof globalThis.fetch>(async () => {
      await Promise.resolve();
      throw new TypeError("offline");
    });
    const meter = createWatchMeter({ url: WATCH_URL, viewerId: () => "viewer-123456", fetch: failing });
    play(meter, 0, 3);
    meter.flush();
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalledWith("could not report watch time", expect.any(TypeError));
    });
    error.mockRestore();
  });
});
