import { AUTH_CLIENT_COUNTRY_HEADER, AUTH_CLIENT_IP_HEADER, stampAuthClientIp } from "@server/auth/client-ip";
import { describe, expect, it } from "vitest";

function request(headers: Record<string, string>): Request {
  return new Request("http://localhost/api/auth/sign-in/email", { method: "POST", headers });
}

const socket = (address: string) => ({ requestIP: () => ({ address }) });

describe("stampAuthClientIp", () => {
  it("uses the socket address and ignores X-Forwarded-For without TRUST_PROXY", () => {
    const req = request({ "x-forwarded-for": "203.0.113.9" });
    stampAuthClientIp({ request: req, server: socket("198.51.100.1") }, false);
    expect(req.headers.get(AUTH_CLIENT_IP_HEADER)).toBe("198.51.100.1");
  });

  it("uses the hop the proxy appended with TRUST_PROXY", () => {
    const req = request({ "x-forwarded-for": "203.0.113.9, 192.0.2.7" });
    stampAuthClientIp({ request: req, server: socket("10.0.0.2") }, true);
    expect(req.headers.get(AUTH_CLIENT_IP_HEADER)).toBe("192.0.2.7");
  });

  it("drops a country the client sent itself", () => {
    const req = request({ [AUTH_CLIENT_COUNTRY_HEADER]: "PT" });
    stampAuthClientIp({ request: req, server: null }, false);
    expect(req.headers.get(AUTH_CLIENT_COUNTRY_HEADER)).toBeNull();
  });

  it("drops a value the client sent itself", () => {
    const req = request({ [AUTH_CLIENT_IP_HEADER]: "192.0.2.200" });
    stampAuthClientIp({ request: req, server: null }, false);
    expect(req.headers.get(AUTH_CLIENT_IP_HEADER)).toBeNull();
  });
});
