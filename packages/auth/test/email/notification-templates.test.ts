import { describe, expect, it } from "vitest";

import {
  DEFAULT_BRANDING,
  exportReadyEmail,
  memberJoinedEmail,
  recordingEmail,
  reviewRequestedEmail,
  videoFailedEmail,
  videoReadyEmail,
  webhookNoticeEmail,
  weeklySummaryEmail,
} from "../../src/email";

const PREFERENCES = "https://app.example.com/settings/account#notifications";
const VIDEO = {
  brand: DEFAULT_BRANDING,
  userName: "Ada",
  videoTitle: "Quarterly <review>",
  organizationName: "Acme",
  videoUrl: "https://app.example.com/videos/vid_1",
  preferencesUrl: PREFERENCES,
};

describe("product notification emails (CFGO-11)", () => {
  it("says a video failed, why, and how to turn the email off", () => {
    const email = videoFailedEmail({ ...VIDEO, reason: "The file is not a video" });
    expect(email.subject).toBe("“Quarterly <review>” could not be processed");
    expect(email.text).toContain("Reason: The file is not a video");
    expect(email.text).toContain(VIDEO.videoUrl);
    expect(email.text).toContain(PREFERENCES);
    expect(email.html).toContain(`href="${PREFERENCES}"`);
    expect(email.html).toContain("Quarterly &lt;review&gt;");
  });

  it("leaves the reason out when there is none", () => {
    expect(videoFailedEmail({ ...VIDEO, reason: null }).text).not.toContain("Reason:");
  });

  it("says a video is ready", () => {
    const email = videoReadyEmail(VIDEO);
    expect(email.subject).toBe("“Quarterly <review>” is ready");
    expect(email.text).toContain("is ready to play");
  });

  it("names the live stream a recording came from, ready or failed", () => {
    const ready = recordingEmail({ ...VIDEO, streamName: "Town hall", ready: true });
    expect(ready.subject).toBe("The recording of Town hall is ready");
    const failed = recordingEmail({ ...VIDEO, streamName: "Town hall", ready: false, reason: "Disk full" });
    expect(failed.subject).toBe("The recording of Town hall failed");
    expect(failed.text).toContain("Reason: Disk full");
  });

  it("tells owners who joined and with which role", () => {
    const email = memberJoinedEmail({
      brand: DEFAULT_BRANDING,
      userName: "Ada",
      memberName: "Grace",
      memberEmail: "grace@example.com",
      organizationName: "Acme",
      role: "member",
      membersUrl: "https://app.example.com/members",
      preferencesUrl: PREFERENCES,
    });
    expect(email.subject).toBe("Grace joined Acme");
    expect(email.text).toContain("Grace (grace@example.com) is now a member of Acme.");
  });

  it("links a finished export and says until when it can be downloaded", () => {
    const email = exportReadyEmail({
      brand: DEFAULT_BRANDING,
      subject: "your account data",
      downloadUrl: "https://app.example.com/settings/account#data",
      expiresAt: new Date("2027-01-12T00:00:00Z"),
    });
    expect(email.subject).toBe("The export of your account data is ready");
    expect(email.text).toContain("until 12 January 2027");
  });

  it("asks for a review with the title, the requester and their comment, escaped", () => {
    const email = reviewRequestedEmail({ ...VIDEO, requesterName: "Grace", comment: "Look at <the end>" });
    expect(email.subject).toBe("Review requested: “Quarterly <review>”");
    expect(email.text).toContain("Grace asked for a review of “Quarterly <review>” in Acme.");
    expect(email.text).toContain("Comment: Look at <the end>");
    expect(email.html).toContain("Look at &lt;the end&gt;");
    expect(email.text).toContain(VIDEO.videoUrl);
  });

  it("sums up a week with its change, top videos and new videos", () => {
    const email = weeklySummaryEmail({
      brand: DEFAULT_BRANDING,
      userName: "Ada",
      organizationName: "Acme",
      weekStart: new Date("2026-12-07T00:00:00Z"),
      weekEnd: new Date("2026-12-13T23:59:59Z"),
      views: 1500,
      previousViews: 1000,
      watchSeconds: 7500,
      previousWatchSeconds: 0,
      topVideos: [{ title: "Launch <cut>", url: VIDEO.videoUrl, views: 1 }],
      newVideos: [{ title: "Teaser", url: VIDEO.videoUrl }],
      newVideoCount: 1,
      analyticsUrl: "https://app.example.com/analytics",
      preferencesUrl: PREFERENCES,
    });
    expect(email.subject).toBe("Your week in Acme");
    expect(email.text).toContain("from 7 December 2026 to 13 December 2026");
    expect(email.text).toContain("- Views, +50% from the week before: 1,500");
    expect(email.text).toContain("- Watch time, up from none the week before: 2 h 5 min");
    expect(email.text).toContain("- Launch <cut>: 1 view");
    expect(email.text).toContain("- Teaser");
    expect(email.html).toContain("Launch &lt;cut&gt;");
  });

  it("sums up a quiet week without empty lists", () => {
    const email = weeklySummaryEmail({
      brand: DEFAULT_BRANDING,
      userName: null,
      organizationName: "Acme",
      weekStart: new Date("2026-12-07T00:00:00Z"),
      weekEnd: new Date("2026-12-13T23:59:59Z"),
      views: 5,
      previousViews: 10,
      watchSeconds: 45,
      previousWatchSeconds: 45,
      topVideos: [],
      newVideos: [],
      newVideoCount: 0,
      analyticsUrl: "https://app.example.com/analytics",
      preferencesUrl: PREFERENCES,
    });
    expect(email.text).toContain("- Views, -50% from the week before: 5");
    expect(email.text).toContain("- Watch time, the same as the week before: 45 seconds");
    expect(email.text).not.toContain("Top videos");
  });

  it("asks for a review without naming anyone when an API key asked", () => {
    const email = reviewRequestedEmail({ ...VIDEO, requesterName: null, comment: null });
    expect(email.text).toContain("Someone asked for a review");
    expect(email.text).not.toContain("Comment:");
  });

  const webhook = {
    brand: { ...DEFAULT_BRANDING, productName: "Acme Video" },
    organizationName: "Acme",
    endpointUrl: "https://hooks.example.com/<x>",
    autoDisableDays: 5,
    webhooksUrl: "https://app.example.com/developers/webhooks",
  };

  it("says a webhook endpoint is failing, under the server's own name", () => {
    const email = webhookNoticeEmail({ ...webhook, turnedOff: false });
    expect(email.subject).toBe("A webhook endpoint is failing");
    expect(email.text).toContain("Endpoint: https://hooks.example.com/<x>");
    expect(email.text).toContain("Acme Video keeps sending new events. If the endpoint keeps failing for 5 days");
    expect(email.text).toContain("you are an owner or admin of Acme.");
    expect(email.text).not.toContain("Vidcastx");
    expect(email.html).toContain("https://hooks.example.com/&lt;x&gt;");
  });

  it("does not threaten to turn an endpoint off when the server never does", () => {
    const email = webhookNoticeEmail({ ...webhook, turnedOff: false, autoDisableDays: 0 });
    expect(email.text).toContain("Check the delivery log.");
  });

  it("says a webhook endpoint was turned off and what to do", () => {
    const email = webhookNoticeEmail({ ...webhook, turnedOff: true });
    expect(email.subject).toBe("A webhook endpoint was turned off");
    expect(email.text).toContain("turned off after 5 days of failing deliveries");
    expect(email.text).toContain("Open the endpoint:\nhttps://app.example.com/developers/webhooks");
  });

  it("refuses a link that is not http(s)", () => {
    expect(() => webhookNoticeEmail({ ...webhook, turnedOff: true, webhooksUrl: "javascript:alert(1)" })).toThrow(
      TypeError,
    );
    expect(() => videoReadyEmail({ ...VIDEO, preferencesUrl: "javascript:alert(1)" })).toThrow(TypeError);
  });
});
