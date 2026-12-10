import { internalCallerAllowed, isPrivateCaller } from "@server/modules/internal/network-guard";
import { describe, expect, it } from "vitest";

function request(headers: Record<string, string> = {}): Request {
  return new Request("http://api:4001/api/internal/token", { method: "POST", headers });
}

describe("isPrivateCaller", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.18.0.5",
    "192.168.1.10",
    "100.101.102.103",
    "::1",
    "fd00::5",
    "::ffff:10.0.0.5",
  ])("treats %s as private", (address) => {
    expect(isPrivateCaller(address)).toBe(true);
  });

  it.each(["198.51.100.7", "8.8.8.8", "2001:4860:4860::8888", "::ffff:8.8.8.8", "unknown", ""])(
    "treats %s as public",
    (address) => {
      expect(isPrivateCaller(address)).toBe(false);
    },
  );
});

describe("internalCallerAllowed (TX-05)", () => {
  it("allows a worker on the Compose network", () => {
    expect(internalCallerAllowed(request(), "172.18.0.7")).toBe(true);
  });

  it("refuses a caller from the internet", () => {
    expect(internalCallerAllowed(request(), "203.0.113.9")).toBe(false);
  });

  it("refuses an internet client forwarded by a proxy on the private network", () => {
    expect(internalCallerAllowed(request({ "x-forwarded-for": "203.0.113.9" }), "172.18.0.2")).toBe(false);
    expect(internalCallerAllowed(request({ "x-real-ip": "203.0.113.9" }), "172.18.0.2")).toBe(false);
  });

  it("refuses a public caller that claims a private forwarded address", () => {
    expect(internalCallerAllowed(request({ "x-forwarded-for": "10.0.0.1" }), "203.0.113.9")).toBe(false);
  });

  it("refuses when any forwarded hop is public", () => {
    expect(internalCallerAllowed(request({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }), "10.0.0.2")).toBe(false);
  });

  it("allows an in-process request with no socket address", () => {
    expect(internalCallerAllowed(request(), undefined)).toBe(true);
  });
});
