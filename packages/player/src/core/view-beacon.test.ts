import { describe, expect, it, vi } from "vitest";

import { createViewBeacon } from "./view-beacon";

const VIEWS_URL = "https://api.example.com/api/v1/playback/pb_abc/views?token=t";

function fakeFetch(response: Response | Error) {
  return vi.fn<typeof fetch>(async () => {
    await Promise.resolve();
    if (response instanceof Error) throw response;
    return response;
  });
}

describe("createViewBeacon", () => {
  it("posts the viewer id once, however often playback starts", async () => {
    const fetch = fakeFetch(Response.json({ counted: true }));
    const viewerId = vi.fn(() => "viewer-123456");
    const report = createViewBeacon({ url: VIEWS_URL, viewerId, fetch });

    expect(await report()).toBe(true);
    expect(await report()).toBe(false);
    expect(await report()).toBe(false);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(viewerId).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(VIEWS_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ viewerId: "viewer-123456" }),
      keepalive: true,
      credentials: "omit",
    });
  });

  it("does not report again while the first report is still in flight", async () => {
    const fetch = fakeFetch(Response.json({ counted: true }));
    const report = createViewBeacon({ url: VIEWS_URL, viewerId: () => "viewer-123456", fetch });
    const results = await Promise.all([report(), report()]);
    expect(results).toEqual([true, false]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("logs a refusal and never throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetch = fakeFetch(Response.json({ error: "Too many requests" }, { status: 429 }));
    const report = createViewBeacon({ url: VIEWS_URL, viewerId: () => "viewer-123456", fetch });
    await expect(report()).resolves.toBe(true);
    expect(error).toHaveBeenCalledWith("could not count the view: the API answered 429");
    error.mockRestore();
  });

  it("logs a network failure and never throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new TypeError("Failed to fetch");
    const report = createViewBeacon({ url: VIEWS_URL, viewerId: () => "viewer-123456", fetch: fakeFetch(failure) });
    await expect(report()).resolves.toBe(true);
    expect(error).toHaveBeenCalledWith("could not count the view", failure);
    error.mockRestore();
  });

  it("uses the global fetch by default", async () => {
    const fetch = fakeFetch(Response.json({ counted: false }));
    vi.stubGlobal("fetch", fetch);
    const report = createViewBeacon({ url: VIEWS_URL, viewerId: () => "viewer-123456" });
    await report();
    expect(fetch).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("sends the host name of the page the viewer came from, and nothing else of it", async () => {
    const fetch = fakeFetch(Response.json({ counted: true }));
    const report = createViewBeacon({
      url: VIEWS_URL,
      viewerId: () => "viewer-123456",
      referrer: "https://blog.example.com/post?id=7",
      fetch,
    });
    await report();
    expect(fetch.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ viewerId: "viewer-123456", referrer: "blog.example.com" }),
    );
  });
});
