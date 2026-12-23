import { describe, expect, test } from "vitest";

import { issueText } from "#app/features/settings/utils/system-issues";
import { systemStatus } from "#app/test/fixtures";

const issue = (id: string, message = "Something. More about it.") => ({
  id,
  severity: "warning" as const,
  message,
  docsPath: "/docs/self-hosting",
});
const { queues } = systemStatus({
  queues: {
    "video-transcode": { waiting: 18, active: 0, delayed: 0, failed: 0, workers: 0 },
    "webhook-delivery": { waiting: 0, active: 0, delayed: 0, failed: 2, workers: 1 },
  },
});

describe("issueText", () => {
  test("says how many videos wait and how many jobs failed", () => {
    expect(issueText(issue("transcoder-missing"), queues)).toEqual({
      title: "No transcoder is connected",
      detail: "18 videos wait. They stay in the queue until a transcoder starts.",
    });
    expect(issueText(issue("webhook-delivery-failed"), queues).title).toBe("2 webhook jobs failed");
  });

  test("splits any other message into a title and the rest", () => {
    expect(issueText(issue("ai-off", "AI is not configured: no transcripts or captions."), queues)).toEqual({
      title: "AI is not configured",
      detail: "No transcripts or captions.",
    });
    expect(issueText(issue("other", "One thing is wrong."), queues)).toEqual({
      title: "One thing is wrong",
      detail: "",
    });
  });
});
