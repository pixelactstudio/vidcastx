import { describe, expect, it } from "vitest";

import type { EmailBranding } from "../../src/email";
import {
  accountDeletionScheduledEmail,
  DEFAULT_BRANDING,
  emailChangedEmail,
  invitationEmail,
  passwordChangedEmail,
  resetPasswordEmail,
  roleChangedEmail,
  testEmail,
  verificationEmail,
} from "../../src/email";

const BRAND: EmailBranding = DEFAULT_BRANDING;

const URL = "https://api.example.com/api/auth/verify-email?token=abc.def&callbackURL=%2Flibrary";

describe("verificationEmail", () => {
  const email = verificationEmail({ brand: BRAND, userName: "Ada", url: URL, expiresInSeconds: 86_400 });

  it("greets by name and names the product in the subject", () => {
    expect(email.subject).toBe("Verify your email for Vidcastx");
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
    const anonymous = verificationEmail({ brand: BRAND, userName: " ", url: URL, expiresInSeconds: 60 });
    expect(anonymous.text).toContain("Hi,");
    expect(anonymous.text).toContain("expires in 1 minute.");
    expect(verificationEmail({ brand: BRAND, url: URL, expiresInSeconds: 30 }).text).toContain(
      "expires in 30 seconds.",
    );
  });
});

describe("resetPasswordEmail", () => {
  it("explains that ignoring the email keeps the password", () => {
    const email = resetPasswordEmail({ brand: BRAND, userName: "Ada", url: URL, expiresInSeconds: 3600 });
    expect(email.subject).toBe("Reset your Vidcastx password");
    expect(email.text).toContain(URL);
    expect(email.text).toContain("expires in 1 hour");
    expect(email.text).toContain("your password stays the same");
  });
});

describe("invitationEmail", () => {
  const email = invitationEmail({
    brand: BRAND,
    inviterName: "Grace",
    organizationName: "Acme",
    role: "admin",
    url: "https://app.example.com/accept-invitation/inv_123",
    expiresInSeconds: 172_800,
  });

  it("says who invited you, where and as what", () => {
    expect(email.subject).toBe("Grace invited you to Acme on Vidcastx");
    expect(email.text).toContain("Grace invited you to join Acme on Vidcastx as an admin.");
    expect(email.text).toContain("https://app.example.com/accept-invitation/inv_123");
    expect(email.text).toContain("expires in 48 hours");
  });
});

describe("escaping and link safety", () => {
  it("escapes user-controlled names in the HTML body but not in the plain text", () => {
    const email = invitationEmail({
      brand: BRAND,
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
    expect(() => verificationEmail({ brand: BRAND, url: "javascript:alert(1)", expiresInSeconds: 60 })).toThrow(
      TypeError,
    );
    expect(() => verificationEmail({ brand: BRAND, url: "not a url", expiresInSeconds: 60 })).toThrow();
  });
});

describe("branding (CFGP-07)", () => {
  const brand: EmailBranding = {
    productName: "Acme Video",
    logoUrl: "https://cdn.acme.test/logo.png?v=1&size=2",
    footerText: "Acme Inc. <support@acme.test>",
  };
  const email = verificationEmail({ brand, userName: "Ada", url: URL, expiresInSeconds: 86_400 });

  it("uses the product name in the subject, the body and the footer", () => {
    expect(email.subject).toBe("Verify your email for Acme Video");
    expect(email.text).toContain("your Acme Video account");
    expect(email.text).not.toContain("Vidcastx");
    expect(email.html).not.toContain("Vidcastx");
  });

  it("shows the logo in the HTML and the footer line in both bodies, escaped", () => {
    expect(email.html).toContain('<img src="https://cdn.acme.test/logo.png?v=1&amp;size=2" alt="Acme Video"');
    expect(email.html).toContain("Acme Inc. &lt;support@acme.test&gt;");
    expect(email.text).toContain("Acme Inc. <support@acme.test>");
  });

  it("names the product in words, with no logo or footer line by default", () => {
    const plain = verificationEmail({ brand: BRAND, url: URL, expiresInSeconds: 60 });
    expect(plain.html).not.toContain("<img");
    expect(plain.text.trimEnd().endsWith("\n\nVidcastx")).toBe(true);
  });

  it("puts the product name and the footer line under an email, in both bodies", () => {
    expect(email.text.trimEnd().endsWith("Acme Video\nAcme Inc. <support@acme.test>")).toBe(true);
    expect(email.html).toContain(">Acme Video</p>");
  });

  it("gives every email a plain-text body as well as the HTML one", () => {
    const all = [
      email,
      testEmail({ brand, provider: "smtp" }),
      passwordChangedEmail({ brand, resetUrl: "https://app.acme.test/forgot-password" }),
      accountDeletionScheduledEmail({ brand, deleteAt: new Date("2027-01-12T10:00:00Z") }),
    ];
    for (const content of all) {
      expect(content.text.length).toBeGreaterThan(0);
      expect(content.text).not.toContain("<p");
      expect(content.html).toContain("<!doctype html>");
    }
  });
});

describe("the link in full", () => {
  const link = "Or paste this link into your browser:";

  it("is printed only where the link works once", () => {
    const oneTime = verificationEmail({ brand: BRAND, url: URL, expiresInSeconds: 60 });
    const notice = passwordChangedEmail({ brand: BRAND, resetUrl: "https://app.example.com/forgot-password" });
    expect(oneTime.html).toContain(link);
    expect(notice.html).not.toContain(link);
  });
});

describe("security notices (DATA-27)", () => {
  it("tells the user their password changed and how to take the account back", () => {
    const email = passwordChangedEmail({
      brand: BRAND,
      userName: "Ada",
      resetUrl: "https://app.example.com/forgot-password",
    });
    expect(email.subject).toBe("Your Vidcastx password was changed");
    expect(email.text).toContain("Hi Ada,");
    expect(email.text).toContain("https://app.example.com/forgot-password");
    expect(email.text).toContain("If it was not you");
  });

  it("tells the previous address which address the account uses now", () => {
    const email = emailChangedEmail({
      brand: BRAND,
      newEmail: "new@example.com",
      resetUrl: "https://app.example.com/forgot-password",
    });
    expect(email.subject).toBe("The email address of your Vidcastx account was changed");
    expect(email.text).toContain("New address: new@example.com");
  });

  it("says when a deleted account is erased for good, with no action button", () => {
    const email = accountDeletionScheduledEmail({ brand: BRAND, deleteAt: new Date("2027-01-12T23:30:00Z") });
    expect(email.subject).toBe("Your Vidcastx account will be deleted");
    expect(email.text).toContain("Its data is erased for good on: 12 January 2027");
    expect(email.html).not.toContain("<a href");
  });

  it("says who changed the member's role and to what", () => {
    const email = roleChangedEmail({
      brand: BRAND,
      userName: "Ada",
      organizationName: "Acme",
      role: "admin",
      changedBy: "Grace",
      appUrl: "https://app.example.com",
    });
    expect(email.subject).toBe("Your role in Acme is now admin");
    expect(email.text).toContain("You were made an admin of Acme on Vidcastx by Grace.");
    expect(email.text).toContain("https://app.example.com");
  });
});
