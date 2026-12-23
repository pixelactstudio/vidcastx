/** Small HTML pages the LTI endpoints answer with inside the learning platform's frame (MKT-26). */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text made safe for HTML content and quoted attributes. */
export function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

/**
 * The dashboard's light theme: the platform's window around these pages is light. No action is the main one, so
 * "Search" and every "Add" look alike.
 */
const STYLES = `
*{box-sizing:border-box}
body{margin:0;padding:24px;color:#171717;background:#fff;font:14px/20px Geist,system-ui,-apple-system,"Segoe UI",sans-serif}
h1{margin:0;font-size:18px;line-height:28px;font-weight:600}
p{margin:0;color:#525252}
.search{display:flex;gap:8px;margin:20px 0}
.field{position:relative;flex:1;min-width:0}
.field svg{position:absolute;left:12px;top:50%;margin-top:-8px;color:#828282}
input,button{font:inherit;height:36px;border:1px solid #d4d4d4;border-radius:8px;background:#fff;box-shadow:0 1px 2px rgb(10 10 10/5%)}
input{width:100%;padding:0 12px 0 36px;color:#171717}
button{padding:0 14px;font-weight:600;color:#404040;cursor:pointer}
button:hover{background:#f5f5f5;color:#171717}
input:focus-visible,button:focus-visible{outline:2px solid #ff4d00;outline-offset:2px}
ul{list-style:none;margin:4px 0 0;padding:0}
li{display:flex;gap:16px;align-items:center;padding:12px 0;border-top:1px solid #e5e5e5}
li:first-child{border-top:0}
.picture{flex:none;width:96px;height:54px;border-radius:8px;background:#f5f5f5;object-fit:cover}
.words{flex:1;min-width:0}
.title{display:-webkit-box;overflow:hidden;font-weight:500;overflow-wrap:anywhere;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.time{color:#525252;font-variant-numeric:tabular-nums}
.message{display:flex;flex-direction:column;align-items:center;text-align:center;padding:64px 0}
.message.full{justify-content:center;min-height:calc(100vh - 48px);padding:0}
.message h1,.message h2{margin:16px 0 4px;font-size:16px;line-height:24px;font-weight:600}
.icon{display:flex;width:40px;height:40px;align-items:center;justify-content:center;border:1px solid #e5e5e5;border-radius:8px;color:#404040}
.icon.failed{color:#d9043c}
.spinner{width:24px;height:24px;border:2px solid #e5e5e5;border-top-color:#828282;border-radius:50%;animation:turn 1s linear infinite}
@keyframes turn{to{transform:rotate(1turn)}}
@media (prefers-reduced-motion:reduce){.spinner{animation:none}}
@media (pointer:coarse){input,button{height:44px}}
@media (max-width:480px){body{padding:20px 16px}.picture{width:80px;height:45px}}
`;

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
<style>${STYLES}</style>
</head>
<body>
${body}
</body>
</html>`;
}

function icon(size: number, shapes: string): string {
  return `<svg aria-hidden="true" width="${String(size)}" height="${String(size)}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">${shapes}</svg>`;
}

const SEARCH_SHAPES = '<circle cx="9" cy="9" r="6.5"/><path d="M14 14l3.5 3.5"/>';
const ALERT_SHAPES = '<circle cx="10" cy="10" r="8"/><path d="M10 6.5v4M10 13.5v.01"/>';

/** A page that tells the person what went wrong, without internals. */
export function errorPage(message: string): string {
  return page(
    "Could not open the video",
    `<main class="message full"><span class="icon failed">${icon(20, ALERT_SHAPES)}</span><h1>Could not open the video</h1><p>${escapeHtml(message)}</p></main>`,
  );
}

export interface PickableVideo {
  id: string;
  title: string;
  duration: number | null;
  /** The poster; expires after an hour for a private video. */
  thumbnailUrl: string | null;
}

/** "4:05", or "1:20:04" from an hour on. */
function duration(seconds: number | null): string {
  if (seconds === null) return "";
  const total = Math.round(seconds);
  const [hours, minutes] = [Math.floor(total / 3600), Math.floor(total / 60) % 60];
  const rest = String(total % 60).padStart(2, "0");
  if (hours === 0) return `${String(minutes)}:${rest}`;
  return `${String(hours)}:${String(minutes).padStart(2, "0")}:${rest}`;
}

interface PickerOptions {
  session: string;
  query: string;
  videos: PickableVideo[];
  /** How many videos match, of which `videos` are the newest. */
  total: number;
}

function videoRow(session: string, video: PickableVideo): string {
  const title = escapeHtml(video.title);
  const picture = video.thumbnailUrl
    ? `<img class="picture" src="${escapeHtml(video.thumbnailUrl)}" alt="" loading="lazy">`
    : `<span class="picture"></span>`;
  return `<li>${picture}<span class="words"><span class="title">${title}</span><span class="time">${duration(video.duration)}</span></span>
<form method="post" action="deep-link"><input type="hidden" name="session" value="${session}"><input type="hidden" name="videoId" value="${escapeHtml(video.id)}"><button type="submit" aria-label="Add ${title}">Add</button></form></li>`;
}

function countLine({ videos, total }: PickerOptions): string {
  if (total > videos.length) {
    return `The ${String(videos.length)} newest of ${String(total)} videos. Search to find an older one.`;
  }
  return total === 1 ? "1 video" : `${String(total)} videos`;
}

function nothingListed(query: string): string {
  const [heading, text] = query
    ? ["No ready video matches", "Try another word from the title."]
    : ["No ready videos yet", "A video shows here once it is ready to play."];
  return `<div class="message"><span class="icon">${icon(20, SEARCH_SHAPES)}</span><h2>${heading}</h2><p>${text}</p></div>`;
}

interface PickerOptions {
  session: string;
  query: string;
  videos: PickableVideo[];
  /** How many videos match, of which `videos` are the newest. */
  total: number;
}

/** The video picker a Deep Linking request opens: each video posts back with the session. */
export function pickerPage(options: PickerOptions): string {
  const session = escapeHtml(options.session);
  const list =
    options.videos.length > 0
      ? `<p>${countLine(options)}</p>
<ul>${options.videos.map((video) => videoRow(session, video)).join("\n")}</ul>`
      : nothingListed(options.query);
  return page(
    "Add a video",
    `<main><h1>Add a video</h1>
<form class="search" method="get" action="deep-link" role="search"><input type="hidden" name="session" value="${session}"><span class="field">${icon(16, SEARCH_SHAPES)}<input type="search" name="q" value="${escapeHtml(options.query)}" aria-label="Search videos" placeholder="Search by title"></span><button type="submit">Search</button></form>
${list}</main>`,
  );
}

/** Posts the signed answer back to the platform as soon as the page loads. */
export function autoPostPage(action: string, fields: Record<string, string>): string {
  const inputs = Object.entries(fields)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join("");
  return page(
    "Adding the video",
    `<main class="message full"><span class="spinner" aria-hidden="true"></span><h1>Adding the video</h1><p role="status">This window closes by itself.</p>
<form id="answer" method="post" action="${escapeHtml(action)}">${inputs}<noscript><button type="submit">Continue</button></noscript></form></main>
<script>document.getElementById("answer").submit();</script>`,
  );
}
