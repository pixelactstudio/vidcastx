export type { AuthEmailsOptions, InvitationEmailData, RecipientUser } from "./auth-emails";
export { createAuthEmails, EMAIL_LINK_TTL_SECONDS } from "./auth-emails";
export type { MailMessage, Mailer, MailerConfig, MailerDeps, MailTransport, SmtpTransportOptions } from "./mailer";
export { createMailer } from "./mailer";
export type { EmailEnvValues, EmailSettings, SmtpSettings } from "./settings";
export { DEFAULT_EMAIL_FROM, DEFAULT_SMTP_PORT, resolveEmailSettings } from "./settings";
export type { EmailContent } from "./templates";
export { invitationEmail, resetPasswordEmail, verificationEmail } from "./templates";
