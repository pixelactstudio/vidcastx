import { planStaleVideo } from "@server/modules/internal/reaper";
import { describe, expect, it } from "vitest";

const MINUTE = 60_000;
const config = { timeoutMs: 60 * MINUTE, maxRequeues: 2 };
const now = new Date("2026-12-07T12:00:00Z");
const minutesBefore = (minutes: number) => new Date(now.getTime() - minutes * MINUTE);

const video = (overrides: Partial<Parameters<typeof planStaleVideo>[0]> = {}) => ({
  status: "processing" as const,
  updatedAt: minutesBefore(90),
  requeueCount: 0,
  ...overrides,
});

describe("planStaleVideo", () => {
  it("leaves a video alone until it has been idle for the whole timeout", () => {
    expect(planStaleVideo(video({ updatedAt: minutesBefore(59) }), now, config)).toBe("keep");
    expect(planStaleVideo(video({ updatedAt: minutesBefore(60) }), now, config)).toBe("requeue");
  });

  it("re-queues stale dispatched and processing videos", () => {
    expect(planStaleVideo(video({ status: "dispatched" }), now, config)).toBe("requeue");
    expect(planStaleVideo(video({ status: "processing" }), now, config)).toBe("requeue");
  });

  it("fails a video that already used its re-queues", () => {
    expect(planStaleVideo(video({ requeueCount: 1 }), now, config)).toBe("requeue");
    expect(planStaleVideo(video({ requeueCount: 2 }), now, config)).toBe("fail");
  });

  it("never touches videos in other states", () => {
    for (const status of ["draft", "uploaded", "queued", "ready", "failed"] as const) {
      expect(planStaleVideo(video({ status }), now, config)).toBe("keep");
    }
  });
});
