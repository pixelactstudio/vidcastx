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

vidcastx-player > .vidcastx-end-screen {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 1rem;
  font-family: var(--media-font-family, system-ui, sans-serif);
  font-size: 0.875rem;
  line-height: 1.3;
  color: #fff;
  background: rgb(0 0 0 / 0.6);
  border-radius: inherit;
}

vidcastx-player > .vidcastx-end-screen[hidden] {
  display: none;
}

vidcastx-player > .vidcastx-end-screen button {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.125rem;
  max-width: 18rem;
  padding: 0.5rem 0.875rem;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: rgb(255 255 255 / 0.12);
  border: 1px solid rgb(255 255 255 / 0.25);
  border-radius: var(--media-border-radius, 0.375rem);
}

vidcastx-player > .vidcastx-end-screen button:hover,
vidcastx-player > .vidcastx-end-screen button:focus-visible {
  background: var(--media-accent-color, rgb(255 255 255 / 0.25));
  outline: none;
}

vidcastx-player > .vidcastx-end-screen .vidcastx-end-next span {
  font-size: 0.75rem;
  opacity: 0.8;
}

vidcastx-player > .vidcastx-cta {
  position: absolute;
  left: 0.75rem;
  bottom: 4rem;
  z-index: 2;
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  max-width: min(24rem, calc(100% - 1.5rem));
  padding: 0.625rem 0.75rem;
  font-family: var(--media-font-family, system-ui, sans-serif);
  font-size: 0.875rem;
  line-height: 1.3;
  color: #fff;
  background: rgb(0 0 0 / 0.7);
  border-radius: var(--media-border-radius, 0.375rem);
}

vidcastx-player > .vidcastx-cta[hidden] {
  display: none;
}

vidcastx-player .vidcastx-cta-body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
}

vidcastx-player > .vidcastx-end-screen .vidcastx-cta-body {
  flex-basis: 100%;
  align-items: center;
  text-align: center;
}

vidcastx-player .vidcastx-cta-body p {
  margin: 0;
}

vidcastx-player .vidcastx-cta-link {
  display: inline-block;
  padding: 0.375rem 0.875rem;
  font-weight: 600;
  color: #fff;
  text-decoration: none;
  background: var(--media-accent-color, #3b82f6);
  border-radius: var(--media-border-radius, 0.375rem);
}

vidcastx-player .vidcastx-cta-link:focus-visible,
vidcastx-player .vidcastx-cta-close:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

vidcastx-player .vidcastx-cta-close {
  padding: 0 0.25rem;
  font: inherit;
  font-size: 1.125rem;
  line-height: 1;
  color: inherit;
  cursor: pointer;
  background: none;
  border: 0;
}
`;

/** The rules both corner menus (chapters, audio) share inside their shadow roots. */
const CORNER_MENU_CSS = `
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

/** Styles inside the chapters menu's shadow root: the top right corner. */
export const CHAPTERS_CSS = `
:host {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  z-index: 3;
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

${CORNER_MENU_CSS}`;

/**
 * Styles inside the audio menu's shadow root: the top right corner like the
 * chapters menu, below it when the video has chapters (whose open list then
 * covers it).
 */
export const AUDIO_MENU_CSS = `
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

:host([data-below-chapters]) {
  top: 3rem;
}

:host(:not([data-has-tracks])) {
  display: none;
}

:host([data-hidden]:not(:focus-within)) {
  opacity: 0;
  pointer-events: none;
}

${CORNER_MENU_CSS}`;

/**
 * Styles inside the DVR bar's shadow root: a slider across the video above
 * the skin's control bar, filled up to the playhead, with how far behind
 * live it is. It shows and hides with the controls, like the chapters menu.
 */
export const DVR_BAR_CSS = `
:host {
  position: absolute;
  left: 0.75rem;
  right: 0.75rem;
  bottom: var(--vidcastx-dvr-bottom, 3.75rem);
  z-index: 2;
  display: none;
  align-items: center;
  gap: 0.75rem;
  font-family: var(--media-font-family, system-ui, sans-serif);
  font-size: 0.8125rem;
  line-height: 1;
  color: #fff;
  transition: opacity 0.2s ease;
}

:host([data-active]) {
  display: flex;
}

:host([data-hidden]:not(:focus-within)) {
  opacity: 0;
  pointer-events: none;
}

.slider {
  flex: 1;
  min-width: 0;
  height: 1.25rem;
  margin: 0;
  background: transparent;
  cursor: pointer;
  appearance: none;
}

.slider:focus-visible {
  outline: 2px solid var(--media-accent-color, #3b82f6);
  outline-offset: 2px;
  border-radius: 999px;
}

.slider::-webkit-slider-runnable-track {
  height: 0.25rem;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--media-accent-color, #3b82f6) var(--vidcastx-dvr-progress, 100%),
    rgb(255 255 255 / 0.35) var(--vidcastx-dvr-progress, 100%)
  );
}

.slider::-moz-range-track {
  height: 0.25rem;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.35);
}

.slider::-moz-range-progress {
  height: 0.25rem;
  border-radius: 999px;
  background: var(--media-accent-color, #3b82f6);
}

.slider::-webkit-slider-thumb {
  width: 0.875rem;
  height: 0.875rem;
  margin-top: -0.3125rem;
  border: 0;
  border-radius: 50%;
  background: #fff;
  appearance: none;
}

.slider::-moz-range-thumb {
  width: 0.875rem;
  height: 0.875rem;
  border: 0;
  border-radius: 50%;
  background: #fff;
}

.behind {
  flex: none;
  min-width: 3.5rem;
  padding: 0.25rem 0.5rem;
  text-align: center;
  font-variant-numeric: tabular-nums;
  background: rgb(0 0 0 / 0.6);
  border-radius: 999px;
}

:host([data-at-live]) .behind {
  color: var(--media-accent-color, #3b82f6);
  font-weight: 600;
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
