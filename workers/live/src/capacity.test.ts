import { describe, expect, it } from "vitest";

import { SessionSlots } from "./capacity";

describe("SessionSlots", () => {
  it("holds a slot while a session runs, and frees it when the session ends or fails", async () => {
    const slots = new SessionSlots(2);
    let release: () => void = () => undefined;
    const running = slots.hold(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    expect(slots.busy).toBe(1);
    expect(slots.report(new Date("2026-12-10T12:00:00.000Z"))).toEqual({
      slots: 2,
      busy: 1,
      reportedAt: "2026-12-10T12:00:00.000Z",
    });
    release();
    await running;
    expect(slots.busy).toBe(0);

    await expect(slots.hold(() => Promise.reject(new Error("ffmpeg failed")))).rejects.toThrow("ffmpeg failed");
    expect(slots.busy).toBe(0);
  });
});
