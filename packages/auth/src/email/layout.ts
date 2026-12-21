/**
 * The one layout every email shares: a 600px table with inline styles, a
 * hidden preheader, dark-mode colors and a plain-text body kept in step. The
 * product name, logo and footer line come from the instance's settings
 * (`EmailBranding`). Every value is escaped here.
 */

import type { EmailBranding } from "./settings";

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

/** A line of a list in an email: a figure, or a link to a video. */
export interface EmailRow {
  label: string;
  value?: string | undefined;
  url?: string | undefined;
}

export interface EmailSection {
  title: string;
  rows: EmailRow[];
}

export interface Layout {
  heading: string;
  /** The greeting first, then what happened. */
  paragraphs: string[];
  sections?: EmailSection[] | undefined;
  /** A button (and the same link in plain text); omitted for notices that need no action. */
  action?: { label: string; url: string } | undefined;
  footnote: string;
  /** Whose content this is, for the "Sent by" line. */
  organizationName?: string | undefined;
}

/** Email clients have no CSS variables: these follow the web app's tokens. */
const COLORS = {
  page: "#f1f3f3",
  card: "#ffffff",
  border: "#e3e7e8",
  text: "#161b1d",
  body: "#394447",
  muted: "#4b585b",
  brand: "#ff4d00",
  button: "#d83c00",
  buttonText: "#ffffff",
} as const;

const DARK_COLORS = {
  page: "#090b0c",
  card: "#161b1d",
  border: "#394447",
  text: "#f9fbfb",
  body: "#d0d6d8",
  muted: "#9ca8ab",
} as const;

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const DARK_STYLES = `@media (prefers-color-scheme: dark) {
      .page { background: ${DARK_COLORS.page} !important; }
      .card { background: ${DARK_COLORS.card} !important; border-color: ${DARK_COLORS.border} !important; }
      .text { color: ${DARK_COLORS.text} !important; }
      .body { color: ${DARK_COLORS.body} !important; }
      .muted { color: ${DARK_COLORS.muted} !important; }
      .rule { border-color: ${DARK_COLORS.border} !important; }
    }`;

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes text for use in HTML content and double-quoted attributes. */
function escapeHtml(value: string): string {
  return value.replaceAll(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

function assertHttpUrl(value: string): string {
  const protocol = new URL(value).protocol;
  if (protocol !== "http:" && protocol !== "https:") {
    throw new TypeError(`Email links must use http or https, got "${protocol}"`);
  }
  return value;
}

/** "Sent by Vidcastx on video.example.com for Acme.", with what is known. */
function sentBy(brand: EmailBranding, organizationName: string | undefined): string {
  const host = brand.appUrl && URL.canParse(brand.appUrl) ? ` on ${new URL(brand.appUrl).host}` : "";
  const organization = organizationName ? ` for ${organizationName}` : "";
  return `Sent by ${brand.productName}${host}${organization}.`;
}

function rowText({ label, value, url }: EmailRow): string {
  const line = value === undefined ? `- ${label}` : `- ${label}: ${value}`;
  return url === undefined ? line : `${line}\n  ${url}`;
}

function renderText(brand: EmailBranding, layout: Layout): string {
  const { heading, paragraphs, sections = [], action, footnote } = layout;
  const parts = [heading, ...paragraphs];
  for (const section of sections) parts.push([section.title, ...section.rows.map((row) => rowText(row))].join("\n"));
  if (action) parts.push(`${action.label}:\n${action.url}`);
  parts.push(footnote, sentBy(brand, layout.organizationName));
  if (brand.footerText) parts.push(brand.footerText);
  return parts.join("\n\n") + "\n";
}

/** The product's mark drawn with a table, so it shows with images blocked. */
function renderMark(size: number): string {
  const ring = Math.round(size / 6);
  const dot = Math.round(size / 3);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="${String(size)}" height="${String(size)}" align="center" valign="middle" bgcolor="${COLORS.brand}" style="border-radius:${String(Math.round(size * 0.3))}px;line-height:0;font-size:0"><div style="display:inline-block;width:${String(dot)}px;height:${String(dot)}px;border:${String(ring)}px solid ${COLORS.buttonText};border-radius:50%"></div></td></tr></table>`;
}

function renderWordmark(brand: EmailBranding, markSize: number, fontSize: number): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td>${renderMark(markSize)}</td><td class="text" style="padding-left:8px;font-size:${String(fontSize)}px;font-weight:600;color:${COLORS.text}">${escapeHtml(brand.productName)}</td></tr></table>`;
}

function renderHeader(brand: EmailBranding): string {
  if (!brand.logoUrl) return renderWordmark(brand, 24, 20);
  const src = escapeHtml(assertHttpUrl(brand.logoUrl));
  return `<img src="${src}" alt="${escapeHtml(brand.productName)}" height="32" class="text" style="display:block;height:32px;width:auto;border:0;font-size:20px;font-weight:600;color:${COLORS.text}">`;
}

function renderParagraph(text: string): string {
  return `<p class="body" style="margin:0 0 12px;font-size:16px;line-height:24px;color:${COLORS.body}">${escapeHtml(text)}</p>`;
}

function renderRow({ label, value, url }: EmailRow): string {
  const name =
    url === undefined
      ? escapeHtml(label)
      : `<a href="${escapeHtml(url)}" class="body" style="color:${COLORS.body};text-decoration:underline">${escapeHtml(label)}</a>`;
  return `<tr><td class="body rule" style="padding:8px 0;border-bottom:1px solid ${COLORS.border};font-size:14px;line-height:20px;color:${COLORS.body};word-break:break-word">${name}</td><td align="right" valign="top" class="text rule" style="padding:8px 0 8px 12px;border-bottom:1px solid ${COLORS.border};font-size:14px;line-height:20px;font-weight:600;color:${COLORS.text}">${escapeHtml(value ?? "")}</td></tr>`;
}

function renderSection({ title, rows }: EmailSection): string {
  return `<p class="text" style="margin:20px 0 4px;font-size:14px;font-weight:600;color:${COLORS.text}">${escapeHtml(title)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.map((row) => renderRow(row)).join("")}</table>`;
}

function renderAction(action: Layout["action"]): string {
  if (!action) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0"><tr><td bgcolor="${COLORS.button}" style="border-radius:8px"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:10px 18px;font-size:16px;line-height:24px;font-weight:600;color:${COLORS.buttonText};text-decoration:none;border-radius:8px">${escapeHtml(action.label)}</a></td></tr></table>`;
}

function renderFooterLine(line: string): string {
  return `<p class="muted" style="margin:0 0 12px;font-size:14px;line-height:20px;color:${COLORS.muted};word-break:break-word">${escapeHtml(line)}</p>`;
}

/** What a mail client shows next to the subject. */
function renderPreheader(text: string): string {
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(text)}</div>`;
}

function renderHtml(brand: EmailBranding, layout: Layout): string {
  const { heading, paragraphs, sections = [], action, footnote } = layout;
  const footer = [sentBy(brand, layout.organizationName), ...(brand.footerText ? [brand.footerText] : [])];
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <meta name="supported-color-schemes" content="light dark">
    <title>${escapeHtml(heading)}</title>
    <style>
    ${DARK_STYLES}
    </style>
  </head>
  <body class="page" style="margin:0;padding:0;background:${COLORS.page};font-family:${FONT}">
    ${renderPreheader(paragraphs[1] ?? heading)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="page" style="background:${COLORS.page}">
      <tr>
        <td align="center" style="padding:24px 12px">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="card" style="width:100%;max-width:600px;background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:12px;border-collapse:separate">
            <tr>
              <td align="left" style="padding:40px;font-family:${FONT}">
                ${renderHeader(brand)}
                <h1 class="text" style="margin:32px 0 20px;font-size:20px;line-height:30px;font-weight:600;color:${COLORS.text}">${escapeHtml(heading)}</h1>
                ${paragraphs.map((paragraph) => renderParagraph(paragraph)).join("\n                ")}
                ${sections.map((section) => renderSection(section)).join("\n                ")}
                ${renderAction(action)}
                <p class="muted" style="margin:20px 0 0;font-size:14px;line-height:20px;color:${COLORS.muted};word-break:break-word">${escapeHtml(footnote)}</p>
                <div class="rule" style="border-top:1px solid ${COLORS.border};margin:32px 0"></div>
                ${footer.map((line) => renderFooterLine(line)).join("\n                ")}
                ${brand.logoUrl ? "" : `<div style="margin-top:32px">${renderWordmark(brand, 16, 14)}</div>`}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}

/** Both bodies of one email; rejects a link that is not http(s). */
export function render(brand: EmailBranding, subject: string, layout: Layout): EmailContent {
  const links = [layout.action, ...(layout.sections ?? []).flatMap((section) => section.rows)];
  for (const link of links) if (link?.url !== undefined) assertHttpUrl(link.url);
  return { subject, text: renderText(brand, layout), html: renderHtml(brand, layout) };
}
