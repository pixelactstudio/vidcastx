import { app } from "@server/app";
import { describe, expect, it } from "vitest";

function get(path: string) {
  return app.handle(new Request(`http://localhost${path}`));
}

describe("API security headers (OPS-04)", () => {
  it.each(["/health", "/api/auth-providers", "/api/v1/videos", "/api/auth/ok", "/does-not-exist"])(
    "%s sends nosniff, a referrer policy and refuses framing",
    async (path) => {
      const res = await get(path);

      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("x-frame-options")).toBe("DENY");
    },
  );
});
