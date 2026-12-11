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
body{font:15px/1.5 system-ui,sans-serif;margin:24px;color:#111;background:#fff}
ul{list-style:none;padding:0;margin:16px 0}li{border-bottom:1px solid #ddd;padding:8px 0;display:flex;gap:12px;align-items:center;justify-content:space-between}
button{font:inherit;padding:6px 12px;border:1px solid #888;border-radius:6px;background:#f5f5f5;cursor:pointer}
input{font:inherit;padding:6px 8px;border:1px solid #888;border-radius:6px}
.muted{color:#666}
</style>
</head>
<body>
${body}
</body>
</html>`;
}

/** A page that tells the person what went wrong, without internals. */
export function errorPage(message: string): string {
  return page("Could not open the video", `<h1>Could not open the video</h1><p>${escapeHtml(message)}</p>`);
}

export interface PickableVideo {
  id: string;
  title: string;
  duration: number | null;
}

function duration(seconds: number | null): string {
  if (seconds === null) return "";
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
}

/** The video picker a Deep Linking request opens: each video posts back with the session. */
export function pickerPage(options: { session: string; query: string; videos: PickableVideo[] }): string {
  const session = escapeHtml(options.session);
  const items = options.videos
    .map(
      (video) => `<li><span>${escapeHtml(video.title)} <span class="muted">${duration(video.duration)}</span></span>
<form method="post" action="deep-link"><input type="hidden" name="session" value="${session}"><input type="hidden" name="videoId" value="${escapeHtml(video.id)}"><button type="submit">Add</button></form></li>`,
    )
    .join("\n");
  const list = options.videos.length > 0 ? `<ul>${items}</ul>` : `<p class="muted">No ready video matches.</p>`;
  return page(
    "Add a video",
    `<h1>Add a video</h1>
<form method="get" action="deep-link"><input type="hidden" name="session" value="${session}"><input type="search" name="q" value="${escapeHtml(options.query)}" aria-label="Search videos" placeholder="Search by title"> <button type="submit">Search</button></form>
${list}`,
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
