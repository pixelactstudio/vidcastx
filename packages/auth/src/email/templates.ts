/**
 * Transactional email templates. Pure functions: data in, `{ subject, text, html }` out.
 * No styling beyond inline basics, so they render the same in every mail client.
 */

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

interface Layout {
  appName: string;
  heading: string;
  paragraphs: string[];
  action: { label: string; url: string };
  footnote: string;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes text for use in HTML content and double-quoted attributes. */
export function escapeHtml(value: string): string {
  return value.replaceAll(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

function assertHttpUrl(value: string): string {
  const protocol = new URL(value).protocol;
  if (protocol !== "http:" && protocol !== "https:") {
    throw new TypeError(`Email links must use http or https, got "${protocol}"`);
  }
  return value;
}

function renderText({ appName, heading, paragraphs, action, footnote }: Layout): string {
  return [heading, ...paragraphs, `${action.label}:\n${action.url}`, footnote, appName].join("\n\n") + "\n";
}

function renderHtml({ appName, heading, paragraphs, action, footnote }: Layout): string {
  const body = paragraphs
    .map((paragraph) => `<p style="margin:0 0 16px">${escapeHtml(paragraph)}</p>`)
    .join("\n      ");
  const url = escapeHtml(action.url);
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#18181b">
    <div style="max-width:480px;margin:0 auto;padding:24px;background:#ffffff;border-radius:8px">
      <h1 style="margin:0 0 16px;font-size:18px">${escapeHtml(heading)}</h1>
      ${body}
      <p style="margin:24px 0">
        <a href="${url}" style="display:inline-block;padding:10px 16px;background:#18181b;color:#ffffff;text-decoration:none;border-radius:6px">${escapeHtml(action.label)}</a>
      </p>
      <p style="margin:0 0 16px;font-size:13px;color:#52525b">Or paste this link into your browser:<br><a href="${url}" style="color:#52525b;word-break:break-all">${url}</a></p>
      <p style="margin:0;font-size:13px;color:#52525b">${escapeHtml(footnote)}</p>
    </div>
    <p style="max-width:480px;margin:12px auto 0;font-size:12px;color:#71717a">${escapeHtml(appName)}</p>
  </body>
</html>
`;
}

function render(subject: string, layout: Layout): EmailContent {
  const checked = { ...layout, action: { ...layout.action, url: assertHttpUrl(layout.action.url) } };
  return { subject, text: renderText(checked), html: renderHtml(checked) };
}

function greeting(name: string | null | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? `Hi ${trimmed},` : "Hi,";
}

function plural(count: number, unit: string): string {
  return `${String(count)} ${unit}${count === 1 ? "" : "s"}`;
}

/** How long a link stays valid, in words ("24 hours", "30 minutes"). */
export function describeDuration(seconds: number): string {
  if (seconds >= 3600 && seconds % 3600 === 0) return plural(seconds / 3600, "hour");
  if (seconds >= 60) return plural(Math.round(seconds / 60), "minute");
  return plural(seconds, "second");
}

export interface VerificationEmailInput {
  appName: string;
  userName?: string | null | undefined;
  url: string;
  expiresInSeconds: number;
}

export function verificationEmail(input: VerificationEmailInput): EmailContent {
  return render(`Verify your email for ${input.appName}`, {
    appName: input.appName,
    heading: "Verify your email",
    paragraphs: [
      greeting(input.userName),
      `Confirm your email address to finish creating your ${input.appName} account.`,
    ],
    action: { label: "Verify email", url: input.url },
    footnote: `This link expires in ${describeDuration(input.expiresInSeconds)}. If you did not create an account, you can ignore this email.`,
  });
}

export interface ResetPasswordEmailInput {
  appName: string;
  userName?: string | null | undefined;
  url: string;
  expiresInSeconds: number;
}

export function resetPasswordEmail(input: ResetPasswordEmailInput): EmailContent {
  return render(`Reset your ${input.appName} password`, {
    appName: input.appName,
    heading: "Reset your password",
    paragraphs: [greeting(input.userName), `Someone asked to reset the password of your ${input.appName} account.`],
    action: { label: "Choose a new password", url: input.url },
    footnote: `This link expires in ${describeDuration(input.expiresInSeconds)}. If it was not you, you can ignore this email and your password stays the same.`,
  });
}

export interface InvitationEmailInput {
  appName: string;
  inviterName: string;
  organizationName: string;
  role: string;
  url: string;
  expiresInSeconds: number;
}

export function invitationEmail(input: InvitationEmailInput): EmailContent {
  return render(`${input.inviterName} invited you to ${input.organizationName} on ${input.appName}`, {
    appName: input.appName,
    heading: `Join ${input.organizationName}`,
    paragraphs: [
      "Hi,",
      `${input.inviterName} invited you to join ${input.organizationName} on ${input.appName} as ${input.role}.`,
      "Sign in with this email address, or create an account with it, to accept the invitation.",
    ],
    action: { label: "Accept invitation", url: input.url },
    footnote: `This invitation expires in ${describeDuration(input.expiresInSeconds)}. If you were not expecting it, you can ignore this email.`,
  });
}
