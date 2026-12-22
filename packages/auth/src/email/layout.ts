/**
 * The one layout every email shares: a card on a grey ground built from
 * tables with inline styles (mail programs ignore most else), a hidden
 * preheader, dark-mode and phone rules, and a plain-text body kept in step.
 * The product name, logo and footer line come from the instance's settings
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
  /** The one fact that matters (an address, a reason, an endpoint), in its own block. */
  detail?: { label: string; value: string } | undefined;
  /** What follows the fact: what it means, what to do. */
  closing?: string[] | undefined;
  sections?: EmailSection[] | undefined;
  /**
   * A button (and the same link in the plain text). `quiet` for a way out
   * that most readers should not take; `printLink` for a one-time link, which
   * a reader may have to paste into a browser.
   */
  action?: { label: string; url: string; quiet?: boolean; printLink?: boolean } | undefined;
  /** Under the line at the foot of the card. */
  footnote?: string | undefined;
  /** The account settings page; only emails that can be turned off link to it. */
  preferencesUrl?: string | undefined;
}

/** Email clients have no CSS variables: these are the web app's neutral tokens. */
const LIGHT = {
  page: "#f5f5f5",
  card: "#ffffff",
  line: "#e5e5e5",
  title: "#171717",
  text: "#404040",
  muted: "#525252",
  well: "#fafafa",
  quietLine: "#d4d4d4",
  button: "#171717",
  buttonText: "#ffffff",
} as const;

const DARK = {
  page: "#212121",
  card: "#111111",
  line: "#262626",
  title: "#fafafa",
  text: "#d4d4d4",
  muted: "#a3a3a3",
  well: "#0a0a0a",
  quietLine: "#404040",
  button: "#fafafa",
  buttonText: "#111111",
} as const;

/** Arial: the font most mail programs will show. */
const FONT = "Arial,Helvetica,sans-serif";

const STYLES = `@media (prefers-color-scheme: dark) {
      .page { background: ${DARK.page} !important; }
      .card { background: ${DARK.card} !important; border-color: ${DARK.line} !important; }
      .well { background: ${DARK.well} !important; border-color: ${DARK.line} !important; }
      .title { color: ${DARK.title} !important; }
      .text { color: ${DARK.text} !important; }
      .muted { color: ${DARK.muted} !important; }
      .rule { border-color: ${DARK.line} !important; }
      .button { background: ${DARK.button} !important; border-color: ${DARK.button} !important; }
      .button a { color: ${DARK.buttonText} !important; }
      .quiet { background: ${DARK.card} !important; border-color: ${DARK.quietLine} !important; }
      .quiet a { color: ${DARK.title} !important; }
    }
    @media only screen and (max-width: 480px) {
      .outer { padding: 16px 12px 24px !important; }
      .pad { padding: 24px !important; }
      .under { padding: 16px 24px 0 !important; }
      .action { width: 100% !important; }
      .action a { display: block !important; text-align: center; }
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

const LINK_LEAD = "Or paste this link into your browser:";
const PREFERENCES_LABEL = "Change your notification settings";

function rowText({ label, value, url }: EmailRow): string {
  const line = value === undefined ? `- ${label}` : `- ${label}: ${value}`;
  return url === undefined ? line : `${line}\n  ${url}`;
}

function renderText(brand: EmailBranding, layout: Layout): string {
  const { heading, paragraphs, detail, closing = [], sections = [], action, footnote, preferencesUrl } = layout;
  const parts = [heading, ...paragraphs];
  if (detail) parts.push(`${detail.label}: ${detail.value}`);
  parts.push(...closing);
  for (const section of sections) parts.push([section.title, ...section.rows.map((row) => rowText(row))].join("\n"));
  if (action) parts.push(`${action.label}:\n${action.url}`);
  if (footnote !== undefined) parts.push(footnote);
  if (preferencesUrl !== undefined) parts.push(`${PREFERENCES_LABEL}:\n${preferencesUrl}`);
  parts.push(brand.footerText ? `${brand.productName}\n${brand.footerText}` : brand.productName);
  return parts.join("\n\n") + "\n";
}

/** A presentation table; `rows` are its `<tr>` elements. */
function table(attributes: string, rows: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" ${attributes}>${rows}</table>`;
}

function textStyle(size: 12 | 14 | 16, color: string, margin = "0"): string {
  const line = { 12: 18, 14: 20, 16: 24 }[size];
  return `margin:${margin};font-family:${FONT};font-size:${String(size)}px;line-height:${String(line)}px;color:${color};word-break:break-word`;
}

/** The instance's logo, or its name in words when it has none. */
function renderHeader(brand: EmailBranding): string {
  if (!brand.logoUrl) {
    return `<p class="title" style="${textStyle(16, LIGHT.title)};font-weight:700">${escapeHtml(brand.productName)}</p>`;
  }
  const src = escapeHtml(assertHttpUrl(brand.logoUrl));
  return `<img src="${src}" alt="${escapeHtml(brand.productName)}" height="32" class="title" style="display:block;height:32px;width:auto;border:0;font-family:${FONT};font-size:16px;font-weight:700;color:${LIGHT.title}">`;
}

function renderParagraph(text: string): string {
  return `<p class="text" style="${textStyle(16, LIGHT.text, "16px 0 0")}">${escapeHtml(text)}</p>`;
}

function renderDetail({ label, value }: NonNullable<Layout["detail"]>): string {
  // An address has no space to break at and would push a phone's card wider.
  const wrap = /\s/.test(value) ? "" : ";word-break:break-all";
  return table(
    `width="100%" style="margin:16px 0 0;border-collapse:separate"`,
    `<tr><td class="well" style="padding:12px 16px;background:${LIGHT.well};border:1px solid ${LIGHT.line};border-radius:6px"><p class="muted" style="${textStyle(14, LIGHT.muted)}">${escapeHtml(label)}</p><p class="title" style="${textStyle(16, LIGHT.title, "2px 0 0")}${wrap}">${escapeHtml(value)}</p></td></tr>`,
  );
}

function renderRow({ label, value, url }: EmailRow): string {
  const name =
    url === undefined
      ? escapeHtml(label)
      : `<a href="${escapeHtml(url)}" class="text" style="color:${LIGHT.text};text-decoration:underline">${escapeHtml(label)}</a>`;
  const cell = `border-bottom:1px solid ${LIGHT.line}`;
  return `<tr><td class="text rule" style="padding:8px 0;${cell};${textStyle(14, LIGHT.text)}">${name}</td><td align="right" valign="top" class="title rule" style="padding:8px 0 8px 12px;${cell};${textStyle(14, LIGHT.title)};font-weight:700">${escapeHtml(value ?? "")}</td></tr>`;
}

function renderSection({ title, rows }: EmailSection): string {
  return `<p class="title" style="${textStyle(14, LIGHT.title, "24px 0 4px")};font-weight:700">${escapeHtml(title)}</p>
${table(`width="100%"`, rows.map((row) => renderRow(row)).join(""))}`;
}

/** Outlook ignores the padding of a link, so the cell carries it there (`mso-padding-alt`). */
function renderButton({ label, url, quiet }: NonNullable<Layout["action"]>): string {
  const fill = quiet ? LIGHT.card : LIGHT.button;
  const line = quiet ? LIGHT.quietLine : LIGHT.button;
  const color = quiet ? LIGHT.title : LIGHT.buttonText;
  return table(
    `class="action" style="margin:24px 0 0;border-collapse:separate"`,
    `<tr><td class="${quiet ? "quiet" : "button"}" bgcolor="${fill}" style="background:${fill};border:1px solid ${line};border-radius:6px;mso-padding-alt:12px 20px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:700;color:${color};text-decoration:none">${escapeHtml(label)}</a></td></tr>`,
  );
}

function renderLinkInFull(url: string): string {
  return `<p class="muted" style="${textStyle(14, LIGHT.muted, "24px 0 0")}">${LINK_LEAD}</p><p class="muted" style="${textStyle(14, LIGHT.muted)};word-break:break-all">${escapeHtml(url)}</p>`;
}

function renderSmallPrint({ footnote, preferencesUrl }: Layout): string {
  if (footnote === undefined && preferencesUrl === undefined) return "";
  const note =
    footnote === undefined ? "" : `<p class="muted" style="${textStyle(14, LIGHT.muted)}">${escapeHtml(footnote)}</p>`;
  const link =
    preferencesUrl === undefined
      ? ""
      : `<p style="${textStyle(14, LIGHT.text, "4px 0 0")}"><a href="${escapeHtml(preferencesUrl)}" class="text" style="color:${LIGHT.text};text-decoration:underline">${PREFERENCES_LABEL}</a></p>`;
  return table(
    `width="100%" style="margin:24px 0 0"`,
    `<tr><td class="rule" style="padding:20px 0 0;border-top:1px solid ${LIGHT.line}">${note}${link}</td></tr>`,
  );
}

function renderCard(brand: EmailBranding, layout: Layout): string {
  const { heading, paragraphs, detail, closing = [], sections = [], action } = layout;
  return [
    renderHeader(brand),
    `<h1 class="title" style="margin:24px 0 0;font-family:${FONT};font-size:24px;line-height:32px;font-weight:700;color:${LIGHT.title};word-break:break-word">${escapeHtml(heading)}</h1>`,
    ...paragraphs.map((paragraph) => renderParagraph(paragraph)),
    detail ? renderDetail(detail) : "",
    ...closing.map((paragraph) => renderParagraph(paragraph)),
    ...sections.map((section) => renderSection(section)),
    action ? renderButton(action) : "",
    action?.printLink ? renderLinkInFull(action.url) : "",
    renderSmallPrint(layout),
  ]
    .filter(Boolean)
    .join("\n");
}

function renderUnderCard(brand: EmailBranding): string {
  return [brand.productName, brand.footerText]
    .filter((line) => line !== null)
    .map((line) => `<p class="muted" style="${textStyle(12, LIGHT.muted)}">${escapeHtml(line)}</p>`)
    .join("");
}

/** What a mail client shows next to the subject. */
function renderPreheader(text: string): string {
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(text)}</div>`;
}

function renderHtml(brand: EmailBranding, layout: Layout): string {
  const { heading, paragraphs } = layout;
  const card = table(
    `width="100%" class="card" style="background:${LIGHT.card};border:1px solid ${LIGHT.line};border-radius:8px;border-collapse:separate"`,
    `<tr><td class="pad" align="left" style="padding:40px">
${renderCard(brand, layout)}
</td></tr>`,
  );
  // Outlook ignores max-width, so the width attribute holds the column there.
  const column = table(
    `width="552" style="width:100%;max-width:552px"`,
    `<tr><td>${card}</td></tr><tr><td class="under" align="left" style="padding:16px 40px 0">${renderUnderCard(brand)}</td></tr>`,
  );
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <meta name="supported-color-schemes" content="light dark">
    <title>${escapeHtml(heading)}</title>
    <style>
    ${STYLES}
    </style>
  </head>
  <body class="page" style="margin:0;padding:0;background:${LIGHT.page}">
    ${renderPreheader(paragraphs[1] ?? heading)}
    ${table(`width="100%" class="page" style="background:${LIGHT.page}"`, `<tr><td class="outer" align="center" style="padding:32px 24px">${column}</td></tr>`)}
  </body>
</html>
`;
}

/** Both bodies of one email; rejects a link that is not http(s). */
export function render(brand: EmailBranding, subject: string, layout: Layout): EmailContent {
  const links = [layout.action, ...(layout.sections ?? []).flatMap((section) => section.rows)];
  for (const link of links) if (link?.url !== undefined) assertHttpUrl(link.url);
  if (layout.preferencesUrl !== undefined) assertHttpUrl(layout.preferencesUrl);
  return { subject, text: renderText(brand, layout), html: renderHtml(brand, layout) };
}
