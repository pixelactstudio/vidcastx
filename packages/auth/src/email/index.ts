export type { AuthEmails, AuthEmailsOptions, InvitationEmailData, RecipientUser } from "./auth-emails";
export { createAuthEmails, DEFAULT_BRANDING, EMAIL_LINK_TTL_SECONDS } from "./auth-emails";
export type { Mailbox } from "./mailbox";
export { formatMailbox, parseMailbox } from "./mailbox";
export type {
  MailMessage,
  Mailer,
  MailerConfig,
  MailerDeps,
  MailSender,
  MailTransport,
  SendResult,
  SmtpTransportOptions,
  VerifyResult,
} from "./mailer";
export { createMailer } from "./mailer";
export { EmailProviderError, isPermanentEmailFailure } from "./providers";
export type {
  ApiEmailProvider,
  ApiTransportSettings,
  EmailBranding,
  EmailEnvValues,
  EmailProvider,
  EmailSettings,
  SmtpSettings,
  SmtpTransportSettings,
  TransportSettings,
} from "./settings";
export {
  DEFAULT_API_BASE_URLS,
  DEFAULT_EMAIL_FROM,
  DEFAULT_PRODUCT_NAME,
  DEFAULT_SMTP_PORT,
  EMAIL_PROVIDERS,
  resolveEmailSettings,
} from "./settings";
export type { EmailContent } from "./layout";
export {
  accountDeletionScheduledEmail,
  emailChangedEmail,
  exportReadyEmail,
  invitationEmail,
  memberJoinedEmail,
  recordingEmail,
  reviewRequestedEmail,
  webhookNoticeEmail,
  weeklySummaryEmail,
  videoFailedEmail,
  videoReadyEmail,
  passwordChangedEmail,
  resetPasswordEmail,
  roleChangedEmail,
  testEmail,
  verificationEmail,
} from "./templates";
