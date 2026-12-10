import type { SystemFacts } from "@server/modules/v1/system/status";
import { systemIssues } from "@server/modules/v1/system/status";
import { describe, expect, it } from "vitest";

const queue = (overrides: Partial<{ waiting: number; workers: number; failed: number }> = {}) => ({
  waiting: 0,
  active: 0,
  delayed: 0,
  failed: 0,
  workers: 1,
  ...overrides,
});

function facts(overrides: Partial<SystemFacts> = {}): SystemFacts {
  return {
    checks: { postgres: "up", redis: "up", storage: "up" },
    queues: { "video-transcode": queue(), live: queue() },
    ai: {
      transcription: true,
      insights: true,
      embeddings: true,
      translation: true,
      autoTranslation: false,
      tags: true,
      extraction: true,
    },
    emailProvider: "smtp",
    liveEnabled: false,
    delivery: "presigned",
    maintenance: "off",
    ...overrides,
  };
}

describe("systemIssues (WEB-32)", () => {
  it("finds nothing on a healthy, fully configured server", () => {
    expect(systemIssues(facts())).toEqual([]);
  });

  it("reports a dependency that does not answer as an error with the storage docs", () => {
    const issues = systemIssues(facts({ checks: { postgres: "up", redis: "up", storage: "down" } }));
    expect(issues).toEqual([expect.objectContaining({ id: "storage-down", severity: "error" })]);
    expect(issues[0]?.docsPath).toBe("/docs/self-hosting/storage");
  });

  it("is an error when videos wait and no transcoder is connected, a warning when nothing waits", () => {
    const waiting = systemIssues(facts({ queues: { "video-transcode": queue({ workers: 0, waiting: 3 }) } }));
    expect(waiting[0]).toMatchObject({ id: "transcoder-missing", severity: "error" });
    expect(waiting[0]?.message).toContain("3 video(s) wait");
    const idle = systemIssues(facts({ queues: { "video-transcode": queue({ workers: 0 }) } }));
    expect(idle[0]).toMatchObject({ id: "transcoder-missing", severity: "warning" });
  });

  it("warns about a backlog far larger than the transcoders", () => {
    const issues = systemIssues(facts({ queues: { "video-transcode": queue({ workers: 2, waiting: 40 }) } }));
    expect(issues.map((issue) => issue.id)).toEqual(["transcoder-backlog"]);
  });

  it("names a queue that holds failed jobs", () => {
    const issues = systemIssues(facts({ queues: { "video-transcode": queue(), email: queue({ failed: 2 }) } }));
    expect(issues).toEqual([expect.objectContaining({ id: "email-failed", severity: "warning" })]);
  });

  it("explains email in log mode, AI off, read-only maintenance and live without a worker", () => {
    const issues = systemIssues(
      facts({
        emailProvider: "log",
        ai: {
          transcription: false,
          insights: false,
          embeddings: false,
          translation: false,
          autoTranslation: false,
          tags: false,
          extraction: false,
        },
        maintenance: "read-only",
        liveEnabled: true,
        queues: { "video-transcode": queue(), live: queue({ workers: 0 }) },
      }),
    );
    expect(issues.map((issue) => [issue.id, issue.severity])).toEqual([
      ["live-worker-missing", "error"],
      ["maintenance", "warning"],
      ["email-off", "warning"],
      ["ai-off", "info"],
    ]);
  });

  it("skips a queue Redis could not read", () => {
    expect(systemIssues(facts({ queues: { "video-transcode": null } }))).toEqual([]);
  });
});
