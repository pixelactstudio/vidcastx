import { describe, expect, it } from "bun:test";

import { invitationEmail, resetPasswordEmail, verificationEmail } from "@vidcastx/auth/email";

const URL = "https://api.example.com/api/auth/verify-email?token=abc.def&callbackURL=%2Flibrary";

describe("verificationEmail", () => {
  const email = verificationEmail({ appName: "VidcastX", userName: "Ada", url: URL, expiresInSeconds: 86_400 });

  it("greets by name and names the product in the subject", () => {
    expect(email.subject).toBe("Verify your email for VidcastX");
    expect(email.text).toContain("Hi Ada,");
    expect(email.html).toContain("Hi Ada,");
  });

  it("carries the link in both bodies and says how long it works", () => {
    expect(email.text).toContain(URL);
    expect(email.html).toContain(
      'href="https://api.example.com/api/auth/verify-email?token=abc.def&amp;callbackURL=%2Flibrary"',
    );
    expect(email.text).toContain("expires in 24 hours");
  });

  it("falls back to a plain greeting without a name", () => {
    const anonymous = verificationEmail({ appName: "VidcastX", userName: " ", url: URL, expiresInSeconds: 60 });
    expect(anonymous.text).toContain("Hi,");
    expect(anonymous.text).toContain("expires in 1 minute.");
  });
});

describe("resetPasswordEmail", () => {
  it("explains that ignoring the email keeps the password", () => {
    const email = resetPasswordEmail({ appName: "VidcastX", userName: "Ada", url: URL, expiresInSeconds: 3600 });
    expect(email.subject).toBe("Reset your VidcastX password");
    expect(email.text).toContain(URL);
    expect(email.text).toContain("expires in 1 hour");
    expect(email.text).toContain("your password stays the same");
  });
});

describe("invitationEmail", () => {
  const email = invitationEmail({
    appName: "VidcastX",
    inviterName: "Grace",
    organizationName: "Acme",
    role: "admin",
    url: "https://app.example.com/accept-invitation/inv_123",
    expiresInSeconds: 172_800,
  });

  it("says who invited you, where and as what", () => {
    expect(email.subject).toBe("Grace invited you to Acme on VidcastX");
    expect(email.text).toContain("Grace invited you to join Acme on VidcastX as admin.");
    expect(email.text).toContain("https://app.example.com/accept-invitation/inv_123");
    expect(email.text).toContain("expires in 48 hours");
  });
});

describe("escaping and link safety", () => {
  it("escapes user-controlled names in the HTML body but not in the plain text", () => {
    const email = invitationEmail({
      appName: "VidcastX",
      inviterName: "<b>Eve</b>",
      organizationName: 'Evil "Org" & Co',
      role: "member",
      url: "https://app.example.com/accept-invitation/inv_1",
      expiresInSeconds: 3600,
    });
    expect(email.html).not.toContain("<b>Eve</b>");
    expect(email.html).toContain("&lt;b&gt;Eve&lt;/b&gt;");
    expect(email.html).toContain("Evil &quot;Org&quot; &amp; Co");
    expect(email.text).toContain("<b>Eve</b>");
  });

  it("refuses links that are not http(s)", () => {
    expect(() => verificationEmail({ appName: "VidcastX", url: "javascript:alert(1)", expiresInSeconds: 60 })).toThrow(
      TypeError,
    );
    expect(() => verificationEmail({ appName: "VidcastX", url: "not a url", expiresInSeconds: 60 })).toThrow();
  });
});
