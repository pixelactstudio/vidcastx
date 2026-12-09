import { describe, expect, it } from "vitest";

import type { SimulcastTarget } from "#app/features/live-streams/api/simulcast-queries";
import {
  emptySimulcastForm,
  simulcastFormFromTarget,
  toSimulcastBody,
  toSimulcastPatch,
} from "#app/features/live-streams/utils/simulcast-form";
import { SimulcastTargetFormSchema } from "#app/features/live-streams/validator/simulcast-schema";

const TARGET: SimulcastTarget = {
  id: "sct_1",
  liveStreamId: "ls_1",
  name: "YouTube",
  url: "rtmp://a.rtmp.youtube.com/live2",
  streamKeyHint: "••••qrst",
  enabled: true,
  status: "idle",
  lastError: null,
  statusChangedAt: new Date("2026-12-09T10:00:00Z"),
  createdAt: new Date("2026-12-09T10:00:00Z"),
  updatedAt: new Date("2026-12-09T10:00:00Z"),
};

describe("the simulcast target form", () => {
  it("needs a name, an RTMP or RTMPS server and, for a new target, a key", () => {
    const result = SimulcastTargetFormSchema.safeParse(emptySimulcastForm());
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["name", "url"]));
  });

  it("refuses a server that is not RTMP or RTMPS", () => {
    const values = { ...emptySimulcastForm(), name: "Y", url: "https://example.com", streamKey: "k" };
    expect(SimulcastTargetFormSchema.safeParse(values).success).toBe(false);
  });

  it("asks for the key of a new target", () => {
    const values = { ...emptySimulcastForm(), name: "Y", url: "rtmp://a.rtmp.youtube.com/live2" };
    const result = SimulcastTargetFormSchema.safeParse(values);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["streamKey"]);
  });

  it("starts an existing target's form with an empty key that keeps the stored one", () => {
    const values = simulcastFormFromTarget(TARGET);
    expect(values).toEqual({ name: "YouTube", url: TARGET.url, streamKey: "", enabled: true, keepKey: true });
    expect(SimulcastTargetFormSchema.safeParse(values).success).toBe(true);
    expect(toSimulcastPatch(values)).toEqual({ name: "YouTube", url: TARGET.url, enabled: true });
  });

  it("sends a new key only when one was typed, trimmed", () => {
    const values = { ...simulcastFormFromTarget(TARGET), streamKey: "  new-key  ", name: " Twitch " };
    expect(toSimulcastPatch(values)).toEqual({ name: "Twitch", url: TARGET.url, enabled: true, streamKey: "new-key" });
    expect(toSimulcastBody(values).streamKey).toBe("new-key");
  });
});
