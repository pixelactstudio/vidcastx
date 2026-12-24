import { describe, expect, it } from "vitest";

import type { MailMessage, MailSender } from "../../src/email";
import { createAuthEmails } from "../../src/email";

function recordingSender(): MailSender & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return {
    sent,
    send: (message) => {
      sent.push(message);
      return Promise.resolve();
    },
  };
}

const APP_URL = "https://app.example.com";

describe("security notices (DATA-27)", () => {
  it("send each notice to the user, linking to the web app", async () => {
    const sender = recordingSender();
    const emails = createAuthEmails({ mailer: sender, appUrl: APP_URL });
    const user = { email: "ada@example.com", name: "Ada" };

    await emails.sendPasswordChanged({ user });
    await emails.sendEmailChanged({ user, newEmail: "ada@new.example.com" });
    await emails.sendAccountDeletionScheduled({ user, deleteAt: new Date("2027-01-12T00:00:00Z") });
    await emails.sendRoleChanged({ user, organizationName: "Acme", role: "admin", changedBy: "Grace" });

    expect(sender.sent.map((message) => [message.to, message.subject])).toEqual([
      ["ada@example.com", "Your Vidcastx password was changed"],
      ["ada@example.com", "The email address of your Vidcastx account was changed"],
      ["ada@example.com", "Your Vidcastx account will be deleted"],
      ["ada@example.com", "Your role in Acme is now admin"],
    ]);
    expect(sender.sent[0]?.text).toContain(`${APP_URL}/forgot-password`);
    expect(sender.sent[1]?.text).toContain(`${APP_URL}/forgot-password`);
    expect(sender.sent[3]?.text).toContain(APP_URL);
  });

  it("leave the person who changed a role out when it is unknown", async () => {
    const sender = recordingSender();
    const emails = createAuthEmails({ mailer: sender, appUrl: APP_URL });

    await emails.sendRoleChanged({ user: { email: "ada@example.com" }, organizationName: "Acme", role: "member" });

    expect(sender.sent[0]?.text).toContain("You were made a member of Acme on Vidcastx.");
  });
});

describe("branding", () => {
  it("uses the instance's product name in every email it sends", async () => {
    const sender = recordingSender();
    const emails = createAuthEmails({
      mailer: sender,
      appUrl: APP_URL,
      branding: { productName: "Acme Video", logoUrl: null, footerText: "Acme Inc." },
    });

    await emails.sendResetPassword({ user: { email: "ada@example.com" }, url: `${APP_URL}/reset/xyz` });

    expect(sender.sent[0]?.subject).toBe("Reset your Acme Video password");
    expect(sender.sent[0]?.text).toContain("Acme Inc.");
  });
});
