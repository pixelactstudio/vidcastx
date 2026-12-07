import type { Mailer } from "./mailer";
import { invitationEmail, resetPasswordEmail, verificationEmail } from "./templates";

/** How long each emailed link stays valid. */
export const EMAIL_LINK_TTL_SECONDS = {
  verification: 24 * 60 * 60,
  resetPassword: 60 * 60,
  invitation: 48 * 60 * 60,
} as const;

export interface AuthEmailsOptions {
  mailer: Mailer;
  appName: string;
  /** Origin of the web app (no trailing slash); invitation links point here. */
  appUrl: string;
}

export interface RecipientUser {
  email: string;
  name?: string | null | undefined;
}

export interface InvitationEmailData {
  id: string;
  email: string;
  role: string;
  organization: { name: string };
  inviter: { user: { name: string } };
}

/**
 * The email hooks Better-Auth calls. Delivery runs in the background and
 * never rejects: a slow or failing mail server must not delay or fail the
 * request (and response timing must not reveal whether an account exists).
 */
export function createAuthEmails({ mailer, appName, appUrl }: AuthEmailsOptions) {
  function deliver(message: Parameters<Mailer["send"]>[0]): void {
    mailer.send(message).catch((error: unknown) => {
      console.error(`[email] failed to send "${message.subject}"`, error);
    });
  }

  return {
    sendVerificationEmail: ({ user, url }: { user: RecipientUser; url: string }): Promise<void> => {
      const content = verificationEmail({
        appName,
        userName: user.name,
        url,
        expiresInSeconds: EMAIL_LINK_TTL_SECONDS.verification,
      });
      deliver({ to: user.email, ...content });
      return Promise.resolve();
    },

    sendResetPassword: ({ user, url }: { user: RecipientUser; url: string }): Promise<void> => {
      const content = resetPasswordEmail({
        appName,
        userName: user.name,
        url,
        expiresInSeconds: EMAIL_LINK_TTL_SECONDS.resetPassword,
      });
      deliver({ to: user.email, ...content });
      return Promise.resolve();
    },

    sendInvitationEmail: (data: InvitationEmailData): Promise<void> => {
      const content = invitationEmail({
        appName,
        inviterName: data.inviter.user.name,
        organizationName: data.organization.name,
        role: data.role,
        url: `${appUrl}/accept-invitation/${encodeURIComponent(data.id)}`,
        expiresInSeconds: EMAIL_LINK_TTL_SECONDS.invitation,
      });
      deliver({ to: data.email, ...content });
      return Promise.resolve();
    },
  };
}
