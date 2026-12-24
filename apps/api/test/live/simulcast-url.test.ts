import { checkSimulcastUrl, parseSimulcastUrl, publishUrlOf } from "@server/live/simulcast-url";
import { describe, expect, it } from "vitest";

const resolveTo = (addresses: string[]) => () => Promise.resolve(addresses);

describe("parseSimulcastUrl", () => {
  it.each([
    ["rtmp://a.rtmp.youtube.com/live2", "rtmp://a.rtmp.youtube.com/live2"],
    ["rtmps://live-api-s.facebook.com:443/rtmp/", "rtmps://live-api-s.facebook.com:443/rtmp"],
    ["  rtmp://live.twitch.tv/app  ", "rtmp://live.twitch.tv/app"],
  ])("accepts %s", (raw, url) => {
    expect(parseSimulcastUrl(raw)).toEqual({ ok: true, url });
  });

  it.each([
    ["not a URL", "a.rtmp.youtube.com/live2", "The server URL is not valid"],
    ["another protocol", "https://a.rtmp.youtube.com/live2", "The server URL must start with rtmp:// or rtmps://"],
    ["SRT", "srt://example.com:8890", "The server URL must start with rtmp:// or rtmps://"],
    ["credentials", "rtmp://user:pass@example.com/live", "The server URL must not contain credentials"],
    ["a fragment", "rtmp://example.com/live#key", "The server URL must not contain a fragment"],
  ])("refuses %s", (_case, raw, error) => {
    expect(parseSimulcastUrl(raw)).toEqual({ ok: false, error });
  });
});

describe("checkSimulcastUrl", () => {
  it("accepts a host that resolves to public addresses", async () => {
    const check = await checkSimulcastUrl("rtmp://a.rtmp.youtube.com/live2", {
      allowPrivate: false,
      resolve: resolveTo(["142.250.0.1", "2a00:1450::1"]),
    });
    expect(check).toEqual({ ok: true, url: "rtmp://a.rtmp.youtube.com/live2" });
  });

  it.each([["127.0.0.1"], ["10.0.0.5"], ["169.254.169.254"], ["::1"], ["fd00::1"]])(
    "refuses a host that resolves to %s",
    async (address) => {
      const check = await checkSimulcastUrl("rtmp://sneaky.example/live", {
        allowPrivate: false,
        resolve: resolveTo(["93.184.216.34", address]),
      });
      expect(check).toEqual({
        ok: false,
        error: "The server URL must not point to a private, loopback or link-local address",
      });
    },
  );

  it("refuses a private IP literal without resolving anything", async () => {
    const check = await checkSimulcastUrl("rtmp://192.168.1.10/live", {
      allowPrivate: false,
      resolve: () => Promise.reject(new Error("must not resolve")),
    });
    expect(check.ok).toBe(false);
  });

  it("refuses a host that does not resolve", async () => {
    const check = await checkSimulcastUrl("rtmp://nowhere.invalid/live", {
      allowPrivate: false,
      resolve: () => Promise.reject(new Error("ENOTFOUND")),
    });
    expect(check).toEqual({ ok: false, error: "The server's host could not be resolved" });
  });

  it("lets private hosts through when allowed (local development)", async () => {
    const check = await checkSimulcastUrl("rtmp://mediamtx:1935/live", {
      allowPrivate: true,
      resolve: resolveTo(["172.18.0.4"]),
    });
    expect(check).toEqual({ ok: true, url: "rtmp://mediamtx:1935/live" });
  });

  it("still checks the shape when private hosts are allowed", async () => {
    const check = await checkSimulcastUrl("http://example.com", { allowPrivate: true });
    expect(check.ok).toBe(false);
  });
});

describe("publishUrlOf", () => {
  it("appends the key as the last path segment, as OBS does", () => {
    expect(publishUrlOf("rtmp://a.rtmp.youtube.com/live2", "abcd-efgh")).toBe(
      "rtmp://a.rtmp.youtube.com/live2/abcd-efgh",
    );
    expect(publishUrlOf("rtmp://live.twitch.tv/app/", "live_1_x")).toBe("rtmp://live.twitch.tv/app/live_1_x");
  });
});
