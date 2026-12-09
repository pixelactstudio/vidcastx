/**
 * Styles of `<vidcastx-player>` itself. The element renders in the light
 * DOM (the Video.js player, skin and media need to find each other there),
 * so these rules are adopted by the document or shadow root it lives in.
 *
 * Theming: the Video.js skin variables (`--media-accent-color`,
 * `--media-border-radius`, `--media-font-family`, …) set on the element or an
 * ancestor style the controls, and the chapters menu and messages follow the
 * same variables. `--vidcastx-aspect-ratio` overrides the video's own ratio.
 */
export const PLAYER_CSS = `
vidcastx-player {
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: var(--vidcastx-aspect-ratio, var(--vidcastx-video-aspect-ratio, 16 / 9));
  background: var(--vidcastx-background, #000);
  border-radius: var(--media-border-radius, 0);
  color-scheme: dark;
  isolation: isolate;
}

vidcastx-player > video-player > video-skin,
vidcastx-player > live-video-player > live-video-skin {
  display: block;
  width: 100%;
  height: 100%;
}

vidcastx-player > .vidcastx-message {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  text-align: center;
  font-family: var(--media-font-family, system-ui, sans-serif);
  font-size: 0.875rem;
  line-height: 1.4;
  color: #fff;
  background: var(--vidcastx-background, #000);
  border-radius: inherit;
}

vidcastx-player > .vidcastx-message[hidden] {
  display: none;
}

/* A live stream's waiting, ended and disabled screens cover the player; while it reconnects, the
   last frame stays visible behind the notice. */
vidcastx-player > .vidcastx-live-screen {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  text-align: center;
  font-family: var(--media-font-family, system-ui, sans-serif);
  font-size: 0.9375rem;
  line-height: 1.4;
  color: #fff;
  background: var(--vidcastx-background, #000);
  border-radius: inherit;
}

vidcastx-player[data-live-state="reconnecting"] > .vidcastx-live-screen {
  background: rgb(0 0 0 / 0.55);
  pointer-events: none;
}

vidcastx-player > .vidcastx-live-screen[hidden] {
  display: none;
}
`;

/** Styles inside the chapters menu's shadow root. */
export const CHAPTERS_CSS = `
:host {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  z-index: 2;
  font-family: var(--media-font-family, system-ui, sans-serif);
  font-size: 0.875rem;
  line-height: 1.25;
  transition: opacity 0.2s ease;
}

:host(:not([data-has-chapters])) {
  display: none;
}

:host([data-hidden]:not(:focus-within)) {
  opacity: 0;
  pointer-events: none;
}

button {
  font: inherit;
  color: #fff;
  border: 0;
  cursor: pointer;
}

button:focus-visible {
  outline: 2px solid var(--media-accent-color, #3b82f6);
  outline-offset: 2px;
}

.trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.375rem 0.75rem;
  background: rgb(0 0 0 / 0.6);
  border-radius: 999px;
  backdrop-filter: blur(8px);
}

.trigger:hover {
  background: rgb(0 0 0 / 0.75);
}

.list {
  position: absolute;
  top: calc(100% + 0.375rem);
  right: 0;
  width: max-content;
  min-width: 12rem;
  max-width: min(22rem, calc(100vw - 2rem));
  max-height: min(18rem, 60vh);
  margin: 0;
  padding: 0.25rem;
  overflow-y: auto;
  list-style: none;
  background: rgb(20 20 20 / 0.92);
  border-radius: 0.5rem;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.4);
}

.list[hidden] {
  display: none;
}

.item {
  display: flex;
  gap: 0.75rem;
  width: 100%;
  padding: 0.375rem 0.5rem;
  text-align: start;
  background: transparent;
  border-radius: 0.375rem;
}

.item:hover,
.item:focus-visible {
  background: rgb(255 255 255 / 0.12);
}

.item[aria-current="true"] {
  color: var(--media-accent-color, #3b82f6);
}

.time {
  flex: none;
  min-width: 3.25rem;
  opacity: 0.75;
  font-variant-numeric: tabular-nums;
}
`;

const adopted = new WeakMap<Document | ShadowRoot, Set<string>>();

/**
 * Adds `css` to `root` once. Constructable stylesheets keep the rules out of
 * the page's markup and work under a strict Content Security Policy.
 */
export function adoptStyles(root: Document | ShadowRoot, css: string): void {
  const done = adopted.get(root) ?? new Set<string>();
  if (done.has(css)) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  done.add(css);
  adopted.set(root, done);
}
