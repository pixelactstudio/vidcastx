import { describe, expect, it } from "vitest";

import type { PageBranding } from "#app/features/watch/utils/viewer-page";
import {
  accentVariables,
  brandedPlayerOptions,
  embedFramePolicy,
  siteName,
} from "#app/features/watch/utils/viewer-page";

const BRANDING: PageBranding = { name: "Acme", logoUrl: null, accentColor: "#ff0000", playerColor: "#00ff00" };

describe("embedFramePolicy", () => {
  it("lets any site frame the embed when no domains are set", () => {
    expect(embedFramePolicy([])).toBe("frame-ancestors *");
  });

  it("lets only this app and the listed sites frame it otherwise", () => {
    expect(embedFramePolicy(["example.com", "*.Acme.io"])).toBe("frame-ancestors 'self' example.com *.acme.io");
  });

  it("drops anything that is not a host name, so a header can never be injected", () => {
    expect(embedFramePolicy(["example.com; script-src *", "good.dev"])).toBe("frame-ancestors 'self' good.dev");
    expect(embedFramePolicy(["https://bad.dev"])).toBe("frame-ancestors 'self'");
  });
});

describe("siteName", () => {
  it("prefers the organization's brand name", () => {
    expect(siteName(BRANDING, "Vidcastx")).toBe("Acme");
  });

  it("falls back to the product name", () => {
    expect(siteName({ ...BRANDING, name: null }, "Vidcastx")).toBe("Vidcastx");
    expect(siteName(null, "Tube")).toBe("Tube");
  });
});

describe("brandedPlayerOptions", () => {
  it("uses the organization's player colour when the link sets none", () => {
    expect(brandedPlayerOptions({ muted: true }, BRANDING)).toEqual({ muted: true, accentColor: "#00ff00" });
  });

  it("keeps the link's colour", () => {
    expect(brandedPlayerOptions({ accentColor: "#123456" }, BRANDING)).toEqual({ accentColor: "#123456" });
  });

  it("changes nothing without a colour", () => {
    expect(brandedPlayerOptions({}, { ...BRANDING, playerColor: null })).toEqual({});
    expect(brandedPlayerOptions({}, null)).toEqual({});
  });
});

describe("accentVariables", () => {
  it("sets the primary colour and a readable text colour on it", () => {
    expect(accentVariables("#FFCC00")).toEqual({
      "--primary": "#ffcc00",
      "--primary-foreground": "#000000",
      "--ring": "#ffcc00",
    });
    expect(accentVariables("#1a237e")).toMatchObject({ "--primary-foreground": "#ffffff" });
  });

  it("sets nothing without a usable colour", () => {
    expect(accentVariables(null)).toEqual({});
    expect(accentVariables("red")).toEqual({});
    expect(accentVariables("#abc")).toEqual({});
  });
});
