import { DeliveryConfigError, resolveDeliveryConfig } from "@server/modules/v1/playback/delivery";
import { describe, expect, it } from "vitest";

const DEFAULTS = { PLAYBACK_DELIVERY: "presigned", PLAYBACK_CDN_EDGE_AUTH: "none" } as const;

describe("delivery configuration", () => {
  it("presigns by default and ignores CDN settings until CDN mode is on", () => {
    expect(resolveDeliveryConfig(DEFAULTS)).toEqual({ mode: "presigned" });
    expect(resolveDeliveryConfig({ ...DEFAULTS, PLAYBACK_CDN_URL: "https://cdn.example.com" })).toEqual({
      mode: "presigned",
    });
  });

  it("serves through the CDN, with signed videos presigned unless the edge checks tokens", () => {
    expect(
      resolveDeliveryConfig({ ...DEFAULTS, PLAYBACK_DELIVERY: "cdn", PLAYBACK_CDN_URL: "https://cdn.example.com/" }),
    ).toEqual({ mode: "cdn", cdnUrl: "https://cdn.example.com", edgeAuth: { kind: "none" } });
    expect(
      resolveDeliveryConfig({
        PLAYBACK_DELIVERY: "cdn",
        PLAYBACK_CDN_URL: "https://cdn.example.com",
        PLAYBACK_CDN_EDGE_AUTH: "token",
      }),
    ).toEqual({ mode: "cdn", cdnUrl: "https://cdn.example.com", edgeAuth: { kind: "token" } });
    expect(
      resolveDeliveryConfig({
        PLAYBACK_DELIVERY: "cdn",
        PLAYBACK_CDN_URL: "https://cdn.example.com",
        PLAYBACK_CDN_EDGE_AUTH: "bunny",
        PLAYBACK_CDN_BUNNY_TOKEN_KEY: "bunny-security-key",
      }),
    ).toEqual({
      mode: "cdn",
      cdnUrl: "https://cdn.example.com",
      edgeAuth: { kind: "bunny", tokenKey: "bunny-security-key" },
    });
  });

  it("refuses settings that cannot work", () => {
    expect(() => resolveDeliveryConfig({ ...DEFAULTS, PLAYBACK_DELIVERY: "cdn" })).toThrow(DeliveryConfigError);
    expect(() =>
      resolveDeliveryConfig({ ...DEFAULTS, PLAYBACK_DELIVERY: "cdn", PLAYBACK_CDN_URL: "https://cdn.example.com/v" }),
    ).toThrow(DeliveryConfigError);
    expect(() =>
      resolveDeliveryConfig({
        PLAYBACK_DELIVERY: "cdn",
        PLAYBACK_CDN_URL: "https://cdn.example.com",
        PLAYBACK_CDN_EDGE_AUTH: "bunny",
      }),
    ).toThrow(DeliveryConfigError);
  });
});
