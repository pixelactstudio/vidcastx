import type { MailSender } from "./mailer";
import type { EmailBranding } from "./settings";
import { DEFAULT_PRODUCT_NAME } from "./settings";
import {
  accountDeletionScheduledEmail,
  emailChangedEmail,
  invitationEmail,
  passwordChangedEmail,
  resetPasswordEmail,
  roleChangedEmail,
  verificationEmail,
} from "./templates";

/** How long each emailed link stays valid. */
export const EMAIL_LINK_TTL_SECONDS = {
  verification: 24 * 60 * 60,
  resetPassword: 60 * 60,
  invitation: 48 * 60 * 60,
} as const;

export const DEFAULT_BRANDING: EmailBranding = { productName: DEFAULT_PRODUCT_NAME, logoUrl: null, footerText: null };

export interface AuthEmailsOptions {
  /**
   * Where messages go. The API passes its email queue, which retries
   * delivery in the background; `send` resolves once the message is queued.
   */
  mailer: MailSender;
  /** Origin of the web app (no trailing slash); invitation and security emails link to it. */
  appUrl: string;
  /** Product name, logo and footer line; Vidcastx's own when unset. */
  branding?: EmailBranding | undefined;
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
 * The email hooks Better-Auth calls, plus the security notices. Each one
 * renders the message and hands it to `mailer`, and rejects when that fails
 * (the queue is unreachable), so the caller learns that no email will come.
 * Handing over is quick and the same for every address, so response timing
 * does not reveal whether an account exists.
 */
export function createAuthEmails({ mailer, appUrl, branding = DEFAULT_BRANDING }: AuthEmailsOptions) {
  const brand = branding;
  const resetUrl = `${appUrl}/forgot-password`;

  return {
    sendVerificationEmail: async ({ user, url }: { user: RecipientUser; url: string }): Promise<void> => {
      const content = verificationEmail({
        brand,
        userName: user.name,
        url,
        expiresInSeconds: EMAIL_LINK_TTL_SECONDS.verification,
      });
      await mailer.send({ to: user.email, ...content });
    },

    sendResetPassword: async ({ user, url }: { user: RecipientUser; url: string }): Promise<void> => {
      const content = resetPasswordEmail({
        brand,
        userName: user.name,
        url,
        expiresInSeconds: EMAIL_LINK_TTL_SECONDS.resetPassword,
      });
      await mailer.send({ to: user.email, ...content });
    },

    sendInvitationEmail: async (data: InvitationEmailData): Promise<void> => {
      const content = invitationEmail({
        brand,
        inviterName: data.inviter.user.name,
        organizationName: data.organization.name,
        role: data.role,
        url: `${appUrl}/accept-invitation/${encodeURIComponent(data.id)}`,
        expiresInSeconds: EMAIL_LINK_TTL_SECONDS.invitation,
      });
      await mailer.send({ to: data.email, ...content });
    },

    /** After a password change or reset. */
    sendPasswordChanged: async ({
      user,
      otherSessionsSignedOut,
    }: {
      user: RecipientUser;
      otherSessionsSignedOut?: boolean | undefined;
    }): Promise<void> => {
      const content = passwordChangedEmail({ brand, userName: user.name, resetUrl, otherSessionsSignedOut });
      await mailer.send({ to: user.email, ...content });
    },

    /** After the account's address changed; goes to the previous address. */
    sendEmailChanged: async ({ user, newEmail }: { user: RecipientUser; newEmail: string }): Promise<void> => {
      await mailer.send({ to: user.email, ...emailChangedEmail({ brand, userName: user.name, newEmail, resetUrl }) });
    },

    /** After the user asked to delete their account; `deleteAt` is when the data is erased. */
    sendAccountDeletionScheduled: async ({
      user,
      deleteAt,
    }: {
      user: RecipientUser;
      deleteAt: Date;
    }): Promise<void> => {
      await mailer.send({ to: user.email, ...accountDeletionScheduledEmail({ brand, userName: user.name, deleteAt }) });
    },

    /** After an owner or admin changed the member's role. */
    sendRoleChanged: async ({
      user,
      organizationName,
      role,
      changedBy,
    }: {
      user: RecipientUser;
      organizationName: string;
      role: string;
      changedBy?: string | null | undefined;
    }): Promise<void> => {
      const content = roleChangedEmail({ brand, userName: user.name, organizationName, role, changedBy, appUrl });
      await mailer.send({ to: user.email, ...content });
    },
  };
}

export type AuthEmails = ReturnType<typeof createAuthEmails>;
