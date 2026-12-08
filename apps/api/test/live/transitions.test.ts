import { canTransition, isLive, sessionEffect } from "@server/live/transitions";
import { describe, expect, it } from "vitest";

import type { LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";

const ALLOWED: [LiveStreamStatus, LiveStreamStatus][] = [
  ["idle", "connected"],
  ["idle", "disabled"],
  ["connected", "active"],
  ["connected", "disconnected"],
  ["connected", "idle"],
  ["connected", "disabled"],
  ["active", "disconnected"],
  ["active", "idle"],
  ["active", "disabled"],
  ["disconnected", "connected"],
  ["disconnected", "idle"],
  ["disconnected", "disabled"],
  ["disabled", "idle"],
];

const STATUSES: LiveStreamStatus[] = ["idle", "connected", "active", "disconnected", "disabled"];

describe("canTransition", () => {
  it.each(ALLOWED)("allows %s → %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it("refuses every other move, including staying put", () => {
    const allowed = new Set(ALLOWED.map(([from, to]) => `${from}>${to}`));
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        if (!allowed.has(`${from}>${to}`)) expect(canTransition(from, to), `${from} → ${to}`).toBe(false);
      }
    }
  });

  it("never lets a disabled stream go live without being enabled first", () => {
    expect(canTransition("disabled", "connected")).toBe(false);
    expect(canTransition("disabled", "active")).toBe(false);
  });

  it("never goes active before an encoder connects", () => {
    expect(canTransition("idle", "active")).toBe(false);
    expect(canTransition("disconnected", "active")).toBe(false);
  });
});

describe("isLive", () => {
  it("is true while an encoder is, or was just, publishing", () => {
    expect(STATUSES.filter((status) => isLive(status))).toEqual(["connected", "active", "disconnected"]);
  });
});

describe("sessionEffect", () => {
  it("opens a session when an idle stream's encoder connects", () => {
    expect(sessionEffect("idle", "connected")).toBe("open");
  });

  it("keeps the session across a drop and a reconnect", () => {
    expect(sessionEffect("active", "disconnected")).toBe("none");
    expect(sessionEffect("disconnected", "connected")).toBe("none");
    expect(sessionEffect("connected", "active")).toBe("none");
  });

  it.each([
    ["connected", "idle"],
    ["active", "idle"],
    ["disconnected", "idle"],
    ["active", "disabled"],
    ["disconnected", "disabled"],
  ] as const)("closes the session on %s → %s", (from, to) => {
    expect(sessionEffect(from, to)).toBe("close");
  });

  it("does nothing to sessions when an idle stream is disabled or enabled", () => {
    expect(sessionEffect("idle", "disabled")).toBe("none");
    expect(sessionEffect("disabled", "idle")).toBe("none");
  });
});
