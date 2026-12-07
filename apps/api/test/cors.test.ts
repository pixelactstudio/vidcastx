import { app } from "@server/app";
import { describe, expect, it } from "bun:test";

function preflight(origin: string): Promise<Response> {
  return app.handle(
    new Request("http://localhost/api/v1/videos", {
      method: "OPTIONS",
      headers: { origin, "access-control-request-method": "POST" },
    }),
  );
}

describe("CORS", () => {
  it("allows an origin listed in TRUSTED_ORIGINS", async () => {
    const res = await preflight("http://localhost:4000");
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:4000");
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("does not allow an unlisted origin", async () => {
    const res = await preflight("https://evil.example");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
