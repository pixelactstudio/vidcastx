import { describe, expect, it } from "vitest";

import { docsLink, needsAttention, queueLabel, uptimeText } from "#app/features/settings/utils/system-status";

describe("system status helpers (WEB-32)", () => {
  it("links a docs page on the configured docs site", () => {
    expect(docsLink("https://docs.example.com/", "/docs/self-hosting/email")).toBe(
      "https://docs.example.com/docs/self-hosting/email",
    );
    expect(docsLink(undefined, "/docs/self-hosting/email")).toBeNull();
  });

  it("names the known queues and keeps unknown ones as they are", () => {
    expect(queueLabel("video-transcode")).toBe("Transcoding");
    expect(queueLabel("something-new")).toBe("something-new");
  });

  it("says how long the server has been up in its largest unit", () => {
    expect(uptimeText(12 * 86_400 + 5)).toBe("Up 12 days");
    expect(uptimeText(3600)).toBe("Up 1 hour");
    expect(uptimeText(90)).toBe("Up 1 min");
  });

  it("counts errors and warnings but not information", () => {
    expect(needsAttention([{ severity: "error" }, { severity: "warning" }, { severity: "info" }])).toBe(2);
  });
});
