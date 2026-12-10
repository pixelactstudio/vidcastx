import { afterEach, describe, expect, it, vi } from "vitest";

import type { LogLevel } from "./logger";
import { createLogger, serializeError } from "./logger";

function capture() {
  const lines: { level: LogLevel; record: Record<string, unknown> }[] = [];
  const sink = (level: LogLevel, line: string) => {
    const parsed: unknown = JSON.parse(line);
    if (typeof parsed !== "object" || parsed === null) throw new Error(`not a JSON object: ${line}`);
    lines.push({ level, record: Object.fromEntries(Object.entries(parsed)) });
  };
  return { lines, sink };
}

describe("createLogger (TX-27)", () => {
  it("writes one JSON object per line with the time, level, message and fields", () => {
    const { lines, sink } = capture();
    createLogger({ sink, fields: { service: "transcoder" } }).info("transcode started", { jobId: "7" });

    expect(lines).toHaveLength(1);
    expect(lines[0]?.record).toMatchObject({
      level: "info",
      msg: "transcode started",
      service: "transcoder",
      jobId: "7",
    });
    expect(typeof lines[0]?.record.time).toBe("string");
  });

  it("drops lines below its level", () => {
    const { lines, sink } = capture();
    const log = createLogger({ sink, level: "warn" });
    log.debug("noise");
    log.info("noise");
    log.warn("kept");
    log.error("kept");
    expect(lines.map((line) => line.level)).toEqual(["warn", "error"]);
  });

  it("adds a child's fields to every line, keeping the parent's", () => {
    const { lines, sink } = capture();
    createLogger({ sink, fields: { service: "transcoder" } })
      .child({ jobId: "1" })
      .child({ videoId: "vid_1" })
      .info("done");
    expect(lines[0]?.record).toMatchObject({ service: "transcoder", jobId: "1", videoId: "vid_1" });
  });

  it("keeps an error's message and stack, which JSON.stringify would drop", () => {
    const { lines, sink } = capture();
    createLogger({ sink }).error("failed", { error: new Error("boom") });
    expect(lines[0]?.record.error).toMatchObject({ name: "Error", message: "boom" });
    expect(JSON.stringify(lines[0]?.record.error)).toContain("stack");
  });

  it("still writes the line when a field cannot be serialized", () => {
    const { lines, sink } = capture();
    createLogger({ sink }).info("odd", { big: 1n });
    expect(lines[0]?.record).toMatchObject({ msg: "odd", fields: "unserializable" });
  });
});

describe("createLogger without a sink", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes info to stdout and errors to stderr", () => {
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const log = createLogger();
    log.info("hello");
    log.error("oops");
    expect(String(stdout.mock.calls[0]?.[0])).toContain('"msg":"hello"');
    expect(String(stderr.mock.calls[0]?.[0])).toContain('"msg":"oops"');
  });
});

describe("serializeError", () => {
  it("follows the cause and keeps own fields such as a code", () => {
    const error = Object.assign(new Error("outer", { cause: new Error("inner") }), { code: "ENOSPC" });
    expect(serializeError(error)).toMatchObject({ message: "outer", code: "ENOSPC", cause: { message: "inner" } });
  });

  it("returns anything else unchanged", () => {
    expect(serializeError("plain")).toBe("plain");
  });
});
