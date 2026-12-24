import { buildEnvelope, createErrorReporter, parseDsn } from "@server/lib/error-reporting";
import { authLogLevel, formatTextLine, requestLogger, routeConsoleToLogger } from "@server/lib/request-logger";
import { Elysia } from "elysia";
import { afterEach, describe, expect, it, vi } from "vitest";

// Every console method, so each test can put back what routeConsoleToLogger replaced.
const original = { ...console };
afterEach(() => {
  Object.assign(console, original);
});

async function flushed(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("log settings (CFGP-18)", () => {
  it("writes readable lines with LOG_FORMAT=text, still without tokens", async () => {
    const lines: string[] = [];
    const app = new Elysia()
      .use(
        requestLogger({ stream: { write: (line) => lines.push(line) }, settings: { level: "info", format: "text" } }),
      )
      .get("/api/v1/videos", () => "ok");

    await app.handle(new Request("http://localhost/api/v1/videos?token=SECRET"));
    await flushed();

    expect(lines[0]).toMatch(/^\d{4}-\d\d-\d\dT.* INFO GET \/api\/v1\/videos\?token=\[redacted\] \d+\.\dms/);
    expect(lines[0]).not.toContain("SECRET");
  });

  it("drops lines below LOG_LEVEL", async () => {
    const lines: string[] = [];
    const app = new Elysia()
      .use(
        requestLogger({ stream: { write: (line) => lines.push(line) }, settings: { level: "warn", format: "json" } }),
      )
      .get("/x", () => "ok");

    await app.handle(new Request("http://localhost/x"));
    await flushed();

    expect(lines).toEqual([]);
  });

  it("routes console output through the logger as JSON, with the error's stack, and reports errors", () => {
    const lines: string[] = [];
    const reported: string[] = [];
    routeConsoleToLogger({
      stream: { write: (line) => lines.push(line) },
      settings: { level: "info", format: "json" },
      onError: (error, message) => reported.push(`${error.message}|${message}`),
    });

    console.warn("[Trash] Purged %s expired video(s)", "3");
    console.error("[db] failed", new Error("boom"));
    // oxlint-disable-next-line no-console -- checks that debug output is dropped at the info level
    console.debug("hidden at info");

    const entries = lines.map((line): unknown => JSON.parse(line));
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ level: 40, msg: "[Trash] Purged 3 expired video(s)" });
    expect(entries[1]).toMatchObject({ level: 50, msg: "[db] failed", err: { message: "boom" } });
    expect(reported).toEqual(["boom|[db] failed"]);
  });

  it("passes lines that are not pino JSON through the text formatter unchanged", () => {
    expect(formatTextLine("plain\n")).toBe("plain\n");
    expect(formatTextLine("[1,2]")).toBe("[1,2]");
  });

  it("maps LOG_LEVEL to Better Auth's levels", () => {
    expect(authLogLevel("info")).toBe("warn");
    expect(authLogLevel("trace")).toBe("debug");
    expect(authLogLevel("fatal")).toBe("error");
    expect(authLogLevel("silent")).toBe("off");
    expect(authLogLevel("error")).toBe("error");
  });
});

describe("error reporting (CFGP-18)", () => {
  it("reads a Sentry DSN", () => {
    expect(parseDsn("https://abc123@errors.example.com/sub/42")).toEqual({
      envelopeUrl: "https://errors.example.com/sub/api/42/envelope/",
      publicKey: "abc123",
      dsn: "https://abc123@errors.example.com/sub/42",
    });
    expect(parseDsn("https://errors.example.com/42")).toBeNull();
    expect(parseDsn("not a dsn")).toBeNull();
  });

  it("builds an envelope with the error and its stack", () => {
    const target = parseDsn("https://key@errors.example.com/1");
    if (!target) throw new Error("DSN did not parse");
    const lines = buildEnvelope(target, { error: new TypeError("bad"), environment: "production", message: "ctx" })
      .split("\n")
      .map((line): unknown => JSON.parse(line));

    expect(lines[1]).toEqual({ type: "event" });
    expect(lines[2]).toMatchObject({
      environment: "production",
      exception: { values: [{ type: "TypeError", value: "bad" }] },
      message: { formatted: "ctx" },
    });
  });

  it("sends each message at most once per interval, and nothing without a DSN", () => {
    const send = vi.fn(() => Promise.resolve(new Response(null, { status: 200 })));
    const report = createErrorReporter({ dsn: "https://key@errors.example.com/1", environment: "test", fetch: send });

    report(new Error("same"));
    report(new Error("same"));
    report(new Error("other"));
    expect(send).toHaveBeenCalledTimes(2);

    const silent = vi.fn(() => Promise.resolve(new Response(null)));
    createErrorReporter({ dsn: undefined, environment: "test", fetch: silent })(new Error("x"));
    expect(silent).not.toHaveBeenCalled();
  });
});
