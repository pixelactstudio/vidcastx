/** Small HTML pages the LTI endpoints answer with inside the learning platform's frame (MKT-26). */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text made safe for HTML content and quoted attributes. */
export function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:0;padding:32px;color:#161b1d;background:#fff}
h1{font-size:20px;margin:0}p{margin:4px 0;color:#4b585b}
.top{display:flex;gap:16px;align-items:flex-start;justify-content:space-between}
.brand{display:flex;gap:6px;align-items:center;font-weight:600;font-size:16px;color:#161b1d}
.brand i{width:20px;height:20px;border-radius:6px;background:#ff4d00}
.search{display:flex;gap:8px;margin:20px 0}
input[type=search]{flex:1;min-width:0;font:inherit;padding:8px 12px;border:1px solid #d0d6d8;border-radius:8px}
button{font:inherit;font-weight:600;padding:7px 14px;border:1px solid #d0d6d8;border-radius:8px;background:#fff;color:#394447;cursor:pointer}
button:hover,button:focus-visible{background:#d83c00;border-color:#d83c00;color:#fff}
ul{list-style:none;padding:0;margin:0;border:1px solid #e3e7e8;border-radius:12px;overflow:hidden}
li{display:flex;gap:12px;align-items:center;padding:12px 16px;border-top:1px solid #e3e7e8}li:first-child{border-top:0}
li .title{flex:1;min-width:0;font-weight:500}
.time{font-family:ui-monospace,monospace;color:#4b585b}
.muted{color:#67787c}
.error{min-height:80vh;display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;text-align:center}
.error span{display:flex;width:48px;height:48px;align-items:center;justify-content:center;border-radius:50%;background:#ffe4e6;color:#e11d48;font-size:22px;margin-bottom:8px}
</style>
</head>
<body>
${body}
</body>
</html>`;
}

/** A page that tells the person what went wrong, without internals. */
export function errorPage(message: string): string {
  return page(
    "Could not open the video",
    `<main class="error"><span aria-hidden="true">&#9888;</span><h1>Could not open the video</h1><p>${escapeHtml(message)}</p></main>`,
  );
}

export interface PickableVideo {
  id: string;
  title: string;
  duration: number | null;
  /** The poster; expires after an hour for a private video. */
  thumbnailUrl: string | null;
}

function duration(seconds: number | null): string {
  if (seconds === null) return "";
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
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
  const items = options.videos
    .map(
      (
        video,
      ) => `<li><span class="title">${escapeHtml(video.title)}</span><span class="time">${duration(video.duration)}</span>
<form method="post" action="deep-link"><input type="hidden" name="session" value="${session}"><input type="hidden" name="videoId" value="${escapeHtml(video.id)}"><button type="submit">+ Add</button></form></li>`,
    )
    .join("\n");
  const list = options.videos.length > 0 ? `<ul>${items}</ul>` : `<p class="muted">No ready video matches.</p>`;
  return page(
    "Add a video",
    `<div class="top"><div><h1>Add a video</h1><p>Pick a ready video for this course.</p></div><span class="brand"><i aria-hidden="true"></i>Vidcastx</span></div>
<form class="search" method="get" action="deep-link"><input type="hidden" name="session" value="${session}"><input type="search" name="q" value="${escapeHtml(options.query)}" aria-label="Search videos" placeholder="Search by title"><button type="submit">Search</button></form>
${list}
<p class="muted">Only ready videos are listed.</p>`,
  );
}

/** Posts the signed answer back to the platform as soon as the page loads. */
export function autoPostPage(action: string, fields: Record<string, string>): string {
  const inputs = Object.entries(fields)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join("");
  return page(
    "Adding the video",
    `<form id="answer" method="post" action="${escapeHtml(action)}">${inputs}<noscript><button type="submit">Continue</button></noscript></form>
<script>document.getElementById("answer").submit();</script>`,
  );
}
