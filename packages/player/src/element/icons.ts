/**
 * The player's icons: simple shapes of its own on a 24 grid (32 for the two skip buttons), drawn
 * in the current text colour. Static markup only, never anything a page or the API sent.
 */

const solid = (shapes: string) => `<g fill="currentColor" stroke="none">${shapes}</g>`;
const SPEAKER = solid('<path d="M11.5 4.5 7 8.25H3.5v7.5H7l4.5 3.75z"/>');
const TRIANGLE = '<path d="M7 4.6c0-1 1.1-1.6 1.9-1.1l11 7.4c.8.5.8 1.7 0 2.2l-11 7.4c-.8.5-1.9-.1-1.9-1.1z"/>';
const SPOKES = [0, 45, 90, 135, 180, 225, 270, 315]
  .map(
    (angle, index) =>
      `<path d="M12 2.5v4" opacity="${String(1 - index * 0.1)}" transform="rotate(${String(-angle)} 12 12)"/>`,
  )
  .join("");
// "10", drawn so it needs no font.
const TEN = '<path d="M12 14.5 14 13v9"/><ellipse cx="19.5" cy="17.5" rx="2.75" ry="4.5"/>';

const SHAPES = {
  play: solid(TRIANGLE),
  "play-outline": TRIANGLE,
  pause: solid(
    '<rect x="5" y="3.5" width="4.5" height="17" rx="1"/><rect x="14.5" y="3.5" width="4.5" height="17" rx="1"/>',
  ),
  volume: `${SPEAKER}<path d="M15 9a4.2 4.2 0 0 1 0 6M18 6a8.4 8.4 0 0 1 0 12"/>`,
  "volume-low": `${SPEAKER}<path d="M15 9a4.2 4.2 0 0 1 0 6"/>`,
  "volume-off": `${SPEAKER}<path d="m15.5 9.5 5 5m0-5-5 5"/>`,
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M10.3 3h3.4l.5 2.6 1.6.9 2.5-.9 1.7 3-2 1.7v1.9l2 1.7-1.7 3-2.5-.9-1.6.9-.5 2.6h-3.4l-.5-2.6-1.6-.9-2.5.9-1.7-3 2-1.7v-1.9l-2-1.7 1.7-3 2.5.9 1.6-.9z"/>',
  pip: '<path d="M21 10V7a2.5 2.5 0 0 0-2.5-2.5h-13A2.5 2.5 0 0 0 3 7v10a2.5 2.5 0 0 0 2.5 2.5H9"/><rect x="12.5" y="13" width="9" height="6.5" rx="1.5"/>',
  fullscreen:
    '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3m13 5h3a2 2 0 0 0 2-2v-3"/>',
  "fullscreen-exit":
    '<path d="M8 3v3a2 2 0 0 1-2 2H3m13-5v3a2 2 0 0 0 2 2h3M8 21v-3a2 2 0 0 0-2-2H3m13 5v-3a2 2 0 0 1 2-2h3"/>',
  "chevron-right": '<path d="m9 18 6-6-6-6"/>',
  "chevron-left": '<path d="m15 18-6-6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  captions:
    '<path d="M8 17.5v3.5l4.5-3.5H18a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v7.5a3 3 0 0 0 3 3zM7.5 9h9m-9 4h6"/>',
  audio:
    '<path d="M4 17v-5a8 8 0 0 1 16 0v5"/><rect x="3" y="14" width="4.5" height="6.5" rx="2"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="2"/>',
  quality: '<path d="M5 3v8m0 4v6M12 3v3m0 4v11M19 3v10m0 4v4M2.5 15h5m2-9h5m2 11h5"/>',
  speed:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="1.5"/><path d="m13.2 10.8 3.3-3.3M7 12a5 5 0 0 1 3-4.6"/>',
  flag: '<path d="M5 21V4m0 0h13l-3 4.5 3 4.5H5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 3v18m8-18v18M3 12h18M3 7.5h5m-5 9h5m8-9h5m-5 9h5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3m-4 4v2.5"/>',
  clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 7v5l3.5 2"/>',
  alert: '<circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5m0 3.5v.01"/>',
  broadcast:
    '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4m-8.4 0a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5"/>',
  offline:
    '<path d="m3 3 18 18M8.5 16.2a5 5 0 0 1 7 0M5 12.7a10 10 0 0 1 5-2.7m4.5.3a10 10 0 0 1 4.5 2.4M2 9a15 15 0 0 1 4.2-2.7M10.5 5.1A15 15 0 0 1 22 9M12 20v.01"/>',
  retry: '<path d="M21 4v6h-6M3 20v-6h6M5 9a7.5 7.5 0 0 1 12.4-2.8L21 10M3 14l3.6 3.8A7.5 7.5 0 0 0 19 15"/>',
  replay: '<path d="M3 4v5h5M3.5 9A9 9 0 1 1 3 12"/>',
  spinner: SPOKES,
} as const;

/** The skip buttons' icons sit on a finer grid, for their digits. */
const SKIPS = {
  back: `<path d="M16 5a11.5 11.5 0 1 1-10.9 7.8M20 1l-4 4 4 4"/>${TEN}`,
  forward: `<path d="M16 5a11.5 11.5 0 1 0 10.9 7.8M12 1l4 4-4 4"/>${TEN}`,
} as const;

export type IconName = keyof typeof SHAPES | keyof typeof SKIPS;

function isSkip(name: IconName): name is keyof typeof SKIPS {
  return name in SKIPS;
}

/** The markup of one icon, hidden from assistive technology: its button or heading carries the words. */
export function iconMarkup(name: IconName): string {
  const [box, shapes] = isSkip(name) ? ["0 0 32 32", SKIPS[name]] : ["0 0 24 24", SHAPES[name]];
  return `<svg class="icon icon-${name}" viewBox="${box}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shapes}</svg>`;
}
