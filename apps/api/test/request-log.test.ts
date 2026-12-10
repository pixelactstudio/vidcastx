import { requestLogger } from "@server/lib/request-logger";
import { Elysia } from "elysia";
import { describe, expect, it } from "vitest";

/** An app with the request logger writing into `lines`, and two routes. */
function loggedApp(lines: string[]) {
  return new Elysia()
    .use(requestLogger({ stream: { write: (line) => lines.push(line) } }))
    .get("/api/v1/playback/:id/manifest.m3u8", () => "#EXTM3U")
    .get("/api/v1/direct-uploads/:token/multipart", () => "ok")
    .get("/api/auth/reset-password/:token", () => "ok");
}

/** The logger writes after the response is sent. */
async function flushed(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("request log (OPS-02)", () => {
  it("writes no token from the query string, the path or the Referer", async () => {
    const lines: string[] = [];
    const app = loggedApp(lines);

    await app.handle(
      new Request("http://localhost/api/v1/playback/pb_1/manifest.m3u8?token=PLAYBACK-SECRET", {
        headers: { referer: "https://app.example.com/v/pb_1?token=REFERER-SECRET" },
      }),
    );
    await app.handle(new Request("http://localhost/api/auth/verify-email?token=VERIFY-SECRET&callbackURL=%2F"));
    await app.handle(new Request("http://localhost/api/auth/reset-password/RESET-SECRET?callbackURL=%2Freset"));
    await app.handle(new Request("http://localhost/api/v1/direct-uploads/vcxup_UPLOAD-SECRET/multipart"));
    await flushed();

    const log = lines.join("");
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const secret of ["PLAYBACK-SECRET", "REFERER-SECRET", "VERIFY-SECRET", "RESET-SECRET", "UPLOAD-SECRET"]) {
      expect(log).not.toContain(secret);
    }
    expect(log).not.toContain("token=P");
  });

  it("still names the route and the method", async () => {
    const lines: string[] = [];
    await loggedApp(lines).handle(new Request("http://localhost/api/v1/playback/pb_1/manifest.m3u8?token=x"));
    await flushed();

    const entry: unknown = JSON.parse(lines[0] ?? "{}");
    expect(entry).toMatchObject({ request: { method: "GET", url: expect.stringContaining("/api/v1/playback/pb_1/") } });
  });
});
