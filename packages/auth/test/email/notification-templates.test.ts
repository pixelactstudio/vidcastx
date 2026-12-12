import { describe, expect, it } from "vitest";

import {
  DEFAULT_BRANDING,
  exportReadyEmail,
  memberJoinedEmail,
  recordingEmail,
  videoFailedEmail,
  videoReadyEmail,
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
    expect(email.subject).toBe('"Quarterly <review>" could not be processed');
    expect(email.text).toContain("Reason: The file is not a video");
    expect(email.text).toContain(VIDEO.videoUrl);
    expect(email.text).toContain(PREFERENCES);
    expect(email.html).toContain("Quarterly &lt;review&gt;");
  });

  it("leaves the reason out when there is none", () => {
    expect(videoFailedEmail({ ...VIDEO, reason: null }).text).not.toContain("Reason:");
  });

  it("says a video is ready", () => {
    const email = videoReadyEmail(VIDEO);
    expect(email.subject).toBe('"Quarterly <review>" is ready');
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
});
