/**
 * Styles of `<vidcastx-player>`. The element itself sits in the light DOM (the Video.js player
 * needs its media there), so its few rules are adopted by the document or shadow root it lives in.
 * Everything drawn over the video lives in the shadow root of `<vidcastx-skin>`, out of reach of
 * the page's own styles.
 *
 * Theming: `--media-accent-color` (played part of the timeline, and buttons of calls to action
 * unless `--vidcastx-button-color` is set), `--media-accent-text-color`, `--media-border-radius`,
 * `--media-font-family`, `--media-focus-ring-color`, `--media-object-fit`, and the player's own
 * `--vidcastx-*` colours below. The player is always dark.
 */
export const PLAYER_CSS = `
vidcastx-player {
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: var(--vidcastx-aspect-ratio, var(--vidcastx-video-aspect-ratio, 16 / 9));
  background: var(--vidcastx-background, #0a0a0a);
  border-radius: var(--media-border-radius, 12px);
  color-scheme: dark;
  isolation: isolate;
}

vidcastx-player > video-player,
vidcastx-player > live-video-player {
  display: block;
  width: 100%;
  height: 100%;
}
`;

/** Styles inside the skin's shadow root: controls, menus and the screens over the video. */
export const SKIN_CSS = `
:host {
  --accent: var(--media-accent-color, #ff4d00);
  --button: var(--vidcastx-button-color, var(--accent));
  --surface: var(--vidcastx-surface, #0a0a0a);
  --surface-raised: var(--vidcastx-surface-raised, #1c1c1c);
  --surface-tile: #212121;
  --surface-cover: #111111;
  --border: var(--vidcastx-border, #404040);
  --text: var(--vidcastx-text, #fafafa);
  --text-secondary: #d4d4d4;
  --text-muted: var(--vidcastx-text-muted, #a3a3a3);
  --icon-muted: #737373;
  --chip: rgb(10 10 10 / 78%);
  --scrim: rgb(10 10 10 / 72%);
  --track: rgb(255 255 255 / 28%);
  --buffered: rgb(255 255 255 / 45%);
  --live: var(--vidcastx-live-color, #f82e50);
  --focus: var(--media-focus-ring-color, #ffffff);
  --shadow: 0 2px 2px -1px rgb(0 0 0 / 30%), 0 4px 6px -2px rgb(0 0 0 / 35%), 0 12px 16px -4px rgb(0 0 0 / 50%);
  display: block;
  width: 100%;
  height: 100%;
  color-scheme: dark;
}

media-container {
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--vidcastx-background, #0a0a0a);
  border-radius: var(--media-border-radius, 12px);
  outline: none;
  color: #fff;
  font-family: var(--media-font-family, Geist, ui-sans-serif, system-ui, sans-serif);
  font-size: 14px;
  line-height: 20px;
  text-align: start;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
}

media-container:focus-visible {
  box-shadow: inset 0 0 0 2px var(--focus);
}

media-container[data-fullscreen] {
  border-radius: 0;
}

::slotted(hlsjs-video),
media-poster {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

media-poster:not([data-visible]) {
  display: none;
}

/* A file with sound only has no picture: say so where one would be. The big play button lies over it. */
.sound-only {
  position: absolute;
  inset: 0;
  display: none;
  width: 64px;
  height: 64px;
  margin: auto;
  place-items: center;
  color: #fff;
}

.sound-only .icon {
  width: 24px;
  height: 24px;
}

:host([data-sound-only]) .sound-only {
  display: grid;
}

media-poster img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: var(--media-object-fit, contain);
}

/* Where the captions sit: the media element moves them by this (the browser draws them). */
media-container {
  --media-caption-track-y: -18px;
  --media-caption-track-duration: 0.2s;
}

media-container[data-controls-visible] {
  --media-caption-track-y: -62px;
}

media-container:not([data-layout="wide"]) {
  --vidcastx-cue-size: 12px;
}

/* A small player's controls fill the picture: captions come back when they go. */
media-container[data-controls-visible]:not([data-layout="wide"]) {
  --vidcastx-cue-visibility: hidden;
}

[hidden],
[data-availability="unsupported"],
media-captions-button[data-availability="unavailable"] {
  display: none !important;
}

button,
media-play-button,
media-seek-button,
media-mute-button,
media-captions-button,
media-pip-button,
media-fullscreen-button,
media-live-button {
  box-sizing: border-box;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  margin: 0;
  padding: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: 6px;
  -webkit-user-select: none;
  user-select: none;
}

:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}

.icon {
  flex: none;
  width: 16px;
  height: 16px;
}

.control {
  width: 32px;
  height: 32px;
}

.control:hover {
  background: rgb(255 255 255 / 20%);
}

/* One icon of several, by the button's state. */
media-play-button .icon-pause,
media-play-button[data-paused] .icon-play,
media-play-button[data-ended] .icon-play,
media-mute-button .icon,
media-fullscreen-button .icon-fullscreen-exit {
  display: block;
}

media-play-button[data-paused] .icon-pause,
media-play-button[data-ended] .icon-pause,
media-play-button .icon-play,
media-mute-button .icon-volume-low,
media-mute-button .icon-volume-off,
media-mute-button[data-volume-level="low"] .icon-volume,
media-mute-button[data-muted] .icon-volume,
media-mute-button[data-muted] .icon-volume-low,
media-fullscreen-button[data-fullscreen] .icon-fullscreen,
media-fullscreen-button .icon-fullscreen-exit {
  display: none;
}

media-play-button[data-paused] .icon-play,
media-play-button[data-ended] .icon-play,
media-mute-button[data-volume-level="low"] .icon-volume-low,
media-mute-button[data-muted] .icon-volume-off,
media-fullscreen-button[data-fullscreen] .icon-fullscreen-exit {
  display: block;
}

media-captions-button {
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
}

media-captions-button:not([data-active]) span {
  opacity: 0.6;
}

media-status-announcer {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Controls */

/* No z-index of its own: the shades stay under the captions, which the video paints at 1. */
media-controls {
  position: absolute;
  inset: 0;
  display: block;
  pointer-events: none;
  transition: opacity 0.2s ease;
}

media-controls:not([data-visible]):not(:focus-within) {
  opacity: 0;
}

/* Hidden controls take no taps; a tap shows them first. */
media-controls:not([data-visible]):not(:focus-within) :is(.bar, .tools, .middle > *) {
  pointer-events: none;
}

.bar,
.tools,
.middle > * {
  z-index: 2;
  pointer-events: auto;
}

.shade {
  position: absolute;
  inset-inline: 0;
}

.shade-bottom {
  bottom: 0;
  height: 160px;
  background: linear-gradient(transparent, var(--scrim));
}

.shade-top {
  top: 0;
  display: none;
  height: 72px;
  background: linear-gradient(var(--scrim), transparent);
}

.title-bar {
  position: absolute;
  inset: 0 0 auto;
  box-sizing: border-box;
  height: 72px;
  padding: 16px 20px;
  background: linear-gradient(var(--scrim), transparent);
}

media-title {
  display: block;
  overflow: hidden;
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:host([no-title]) .title-bar {
  display: none;
}

.bar {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0 8px 8px;
}

.timeline-row {
  height: 12px;
  padding: 0 8px;
}

.buttons,
.left,
.right,
.tools,
.time {
  display: flex;
  align-items: center;
}

.buttons {
  justify-content: space-between;
  height: 32px;
}

.left,
.right,
.tools {
  gap: 4px;
}

.left {
  min-width: 0;
}

.time {
  gap: 8px;
  min-width: 0;
  padding-inline-start: 4px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.chapter {
  display: flex;
  gap: 4px;
  align-items: center;
  min-width: 0;
}

.chapter-button {
  gap: 2px;
  min-width: 0;
  padding: 4px 2px 4px 6px;
  font-weight: 500;
  line-height: 20px;
}

.chapter-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.live {
  gap: 6px;
  height: 32px;
  padding: 6px 8px;
  font-weight: 600;
}

.dot {
  width: 8px;
  height: 8px;
  background: var(--text-muted);
  border-radius: 50%;
}

.live[data-live-edge] .dot,
:host([data-transport="webrtc"]) .live .dot {
  background: var(--live);
}

/* Timeline */

media-time-slider {
  position: relative;
  display: block;
  height: 12px;
  cursor: pointer;
  touch-action: none;
}

media-time-slider-chapters {
  position: absolute;
  inset: 0;
}

.segment {
  position: absolute;
  inset-block: 0;
  display: flex;
  align-items: center;
  left: var(--media-slider-chapter-start, 0%);
  width: calc(var(--media-slider-chapter-width, 100%) - 2px);
}

.segment:last-child {
  width: var(--media-slider-chapter-width, 100%);
}

.segment media-slider-track {
  position: relative;
  width: 100%;
  height: 4px;
  overflow: hidden;
  background: var(--track);
  border-radius: 2px;
}

.segment[data-highlighted] media-slider-track {
  height: 6px;
}

media-slider-buffer,
media-slider-fill {
  position: absolute;
  inset-block: 0;
  left: 0;
}

.segment media-slider-buffer {
  width: var(--media-slider-chapter-buffer, 0%);
  background: var(--buffered);
}

.segment media-slider-fill {
  width: var(--media-slider-chapter-fill, 0%);
  background: var(--accent);
}

media-time-slider media-slider-thumb {
  position: absolute;
  top: 0;
  left: var(--media-slider-fill, 0%);
  width: 12px;
  height: 12px;
  background: var(--accent);
  border-radius: 50%;
  translate: -50% 0;
}

media-slider-preview {
  bottom: calc(100% + 8px);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px;
  text-align: center;
  visibility: hidden;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow);
}

media-time-slider[data-pointing] media-slider-preview,
media-time-slider[data-dragging] media-slider-preview {
  visibility: visible;
}

media-slider-thumbnail {
  min-width: 174px;
  max-width: 174px;
  max-height: 174px;
  overflow: hidden;
  border-radius: 6px;
}

media-slider-thumbnail[data-hidden],
media-slider-thumbnail[data-error] {
  display: none;
}

.preview-words {
  display: flex;
  flex-direction: column;
  padding: 2px 6px 4px;
  font-size: 12px;
  line-height: 18px;
}

media-time-slider-chapter-title {
  display: block;
  max-width: 162px;
  overflow: hidden;
  font-weight: 500;
  color: var(--text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

media-slider-value {
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

/* Volume */

media-volume-popover {
  --media-popover-side-offset: 24px;
  box-sizing: border-box;
  width: 36px;
  height: 118px;
  margin: 0;
  padding: 14px 0;
  overflow: visible;
  color: inherit;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow);
}

media-volume-popover:popover-open,
media-volume-popover[data-open] {
  display: flex;
  justify-content: center;
}

media-volume-slider {
  position: relative;
  display: flex;
  justify-content: center;
  width: 32px;
  height: 88px;
  cursor: pointer;
  touch-action: none;
}

media-volume-slider media-slider-track {
  position: relative;
  width: 4px;
  height: 100%;
  background: var(--track);
  border-radius: 2px;
}

media-volume-slider media-slider-fill {
  position: absolute;
  inset: auto 0 0;
  height: var(--media-slider-fill, 0%);
  background: #fff;
  border-radius: 2px;
}

media-volume-slider media-slider-thumb {
  position: absolute;
  bottom: var(--media-slider-fill, 0%);
  left: 50%;
  width: 12px;
  height: 12px;
  background: #fff;
  border-radius: 50%;
  translate: -50% 50%;
}

/* The middle of the picture: play, skip and the spinner. */

.middle {
  position: absolute;
  inset: 0;
  display: flex;
  gap: 32px;
  align-items: center;
  justify-content: center;
}

.chip {
  background: var(--chip);
  border-radius: 9999px;
}

.big-play,
.spinner {
  width: 64px;
  height: 64px;
}

.big-play .icon {
  width: 24px;
  height: 24px;
}

.skip {
  display: none;
}

media-controls[data-started] .big-play:not([data-paused]):not([data-ended]) {
  display: none;
}

media-controls:not([data-started]) :is(.bar, .tools, .shade, .skip) {
  display: none;
}

media-controls:not([data-started]) {
  opacity: 1;
}

media-buffering-indicator {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: none;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

media-buffering-indicator[data-visible] {
  display: flex;
}

.spinner {
  display: flex;
  align-items: center;
  justify-content: center;
}

.spinner .icon {
  width: 28px;
  height: 28px;
  animation: spin 1s steps(8) infinite;
}

media-container:has(media-buffering-indicator[data-visible]) .big-play {
  visibility: hidden;
}

/* A screen says what happens: the spinner must not show through it. */
media-container:has(.screen:not([hidden])) media-buffering-indicator {
  display: none;
}

@keyframes spin {
  to {
    rotate: 360deg;
  }
}

/* Menus */

.menu-shield {
  position: absolute;
  inset: 0;
  z-index: 4;
}

vidcastx-menu {
  position: absolute;
  right: 16px;
  bottom: 64px;
  z-index: 5;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: max-content;
  min-width: 248px;
  max-width: min(300px, calc(100% - 32px));
  max-height: calc(100% - 80px);
  padding: 6px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: var(--shadow);
}

vidcastx-menu[data-view="chapters"] {
  right: auto;
  left: var(--menu-left, 16px);
  width: 300px;
}

.menu-head {
  position: relative;
  display: flex;
  flex: none;
  gap: 8px;
  align-items: center;
  height: 36px;
  padding: 0 12px;
  margin-bottom: 9px;
  border-radius: 6px;
}

.menu-head::after {
  content: "";
  position: absolute;
  inset: 40px 0 auto;
  border-top: 1px solid var(--border);
}

/* The settings' first page is a list alone over a wide player; small ones need its title and close. */
media-container[data-layout="wide"] .menu-head-root {
  display: none;
}

.menu-back {
  height: 36px;
  margin-inline-start: -12px;
  padding-inline-start: 12px;
}

.menu-title {
  flex: 1;
  margin: 0;
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.menu-close {
  display: none;
}

.menu-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.menu-item {
  display: flex;
  flex: none;
  gap: 8px;
  justify-content: flex-start;
  width: 100%;
  min-height: 36px;
  padding: 8px 12px;
  font-weight: 500;
  color: var(--text-secondary);
  text-align: start;
}

.menu-item:hover {
  background: var(--surface-tile);
}

.menu-item .icon-check {
  visibility: hidden;
}

.menu-item[aria-checked="true"] .icon-check {
  visibility: visible;
}

.menu-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.menu-value {
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* Screens over the video. */

.screen {
  position: absolute;
  inset: 0;
  z-index: 3;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  justify-content: safe center;
  padding: 24px;
  overflow: auto;
  text-align: center;
  background: var(--vidcastx-background, #0a0a0a);
}

.screen[data-over] {
  background: var(--scrim);
}

.screen > .icon {
  width: 28px;
  height: 28px;
  color: var(--icon-muted);
}

.screen[data-over] > .icon {
  color: #fff;
}

.screen-words {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 400px;
}

.screen-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 28px;
  color: var(--text);
}

.screen-text {
  margin: 0;
  color: var(--text-muted);
}

.screen[data-over] .screen-text {
  color: #fff;
}

.screen-action {
  margin-top: 12px;
}

.screen-action .icon {
  width: 20px;
  height: 20px;
}

.button {
  gap: 4px;
  height: 36px;
  padding: 0 14px;
  font-weight: 600;
  line-height: 20px;
  color: var(--text-secondary);
  text-decoration: none;
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: 0 1px 2px rgb(10 13 18 / 5%);
}

.button:hover {
  color: var(--text);
  background: var(--surface-tile);
}

/* While a live stream reconnects the last frame stays visible behind the notice. */
.vidcastx-live-screen[data-over] {
  pointer-events: none;
}

.icon-button {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  color: var(--text-secondary);
}

.icon-button:hover {
  color: var(--text);
  background: var(--surface-tile);
}

.icon-button .icon {
  width: 20px;
  height: 20px;
}

.end {
  gap: 32px;
  background: var(--scrim);
}

.end-actions {
  display: flex;
  gap: 12px;
  align-items: stretch;
  justify-content: center;
  max-width: 100%;
}

.end-button {
  box-sizing: border-box;
  display: flex;
  gap: 8px;
  height: 52px;
  padding: 0 16px;
  font-weight: 600;
  color: var(--text);
  background: var(--surface-tile);
  border: 1px solid var(--border);
  border-radius: 8px;
}

.end-button:hover {
  background: var(--surface-raised);
}

.end-next {
  flex: 0 1 auto;
  gap: 12px;
  min-width: 0;
  text-align: start;
}

.end-next-words {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.end-next-label {
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  color: var(--text-muted);
}

.end-next-title {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vidcastx-cta-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  align-items: center;
}

.vidcastx-cta-body p {
  max-width: 400px;
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 28px;
  color: var(--text);
  text-align: center;
}

.vidcastx-cta-link {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  padding: 0 16px;
  font-weight: 600;
  color: var(--media-accent-text-color, var(--on-button, #fff));
  text-decoration: none;
  white-space: nowrap;
  background: var(--button);
  border-radius: 8px;
}

.vidcastx-cta-link:hover {
  filter: brightness(1.08);
}

.vidcastx-cta-link:focus-visible {
  outline-offset: 2px;
}

/* A card over the playing video: a call to action or the resume prompt. */

.card {
  position: absolute;
  z-index: 2;
  box-sizing: border-box;
  display: flex;
  gap: 16px;
  align-items: center;
  max-width: calc(100% - 32px);
  padding: 8px 8px 8px 16px;
  font-weight: 500;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: var(--shadow);
}

.vidcastx-cta {
  top: 16px;
  right: 16px;
  gap: 4px;
}

.vidcastx-cta .vidcastx-cta-body {
  flex-direction: row;
  min-width: 0;
}

.vidcastx-cta .vidcastx-cta-body p {
  max-width: 280px;
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  text-align: start;
}

.vidcastx-cta .vidcastx-cta-link {
  min-height: 36px;
}

.card-actions {
  display: flex;
  flex: none;
  gap: 4px;
  margin-inline-start: auto;
}

.vidcastx-resume {
  bottom: 16px;
  left: 16px;
}

/* The controls, once there are any, sit below the prompt. */
media-controls[data-started][data-visible] ~ .vidcastx-resume {
  bottom: 64px;
}

/* Small players: 44 px targets, transport in the middle, menus that cover the picture. */

media-container:not([data-layout="wide"]) {
  .shade-bottom {
    height: 110px;
  }

  .shade-top {
    display: block;
  }

  .title-bar {
    display: none;
  }

  /* The bar leaves positioning to the controls, so the tools can sit at the player's top. */
  media-controls {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
  }

  .bar {
    position: static;
    flex-direction: column-reverse;
    gap: 0;
    padding: 0 0 6px;
  }

  .timeline-row {
    padding: 0 12px;
  }

  .buttons {
    height: 44px;
    padding: 0 4px 0 12px;
  }

  .tools {
    position: absolute;
    top: 4px;
    right: 4px;
    gap: 0;
  }

  .control {
    width: 44px;
    height: 44px;
    border-radius: 8px;
  }

  .control .icon {
    width: 20px;
    height: 20px;
  }

  /* A phone's own keys set the volume; a muted video still needs a way to its sound. */
  .left > .control {
    display: none;
  }

  .left > media-mute-button[data-muted] {
    display: inline-flex;
    margin-inline-start: -10px;
  }

  .time {
    gap: 6px;
    padding: 0;
    font-size: 12px;
    line-height: 18px;
  }

  .chapter {
    gap: 6px;
  }

  .chapter-button {
    padding-inline: 0;
    line-height: 18px;
  }

  .live {
    height: 44px;
    padding: 0;
    font-size: 12px;
  }

  /* The bar is below the buttons here, so "-1:05" is above it. */
  .timeline-row ::slotted(vidcastx-dvr-bar) {
    --vidcastx-dvr-label-bottom: 25px;
    font-size: 12px;
  }

  .tools media-pip-button {
    order: 1;
  }

  .tools .settings {
    order: 2;
  }

  .skip {
    display: inline-flex;
    width: 44px;
    height: 44px;
  }

  .skip .icon {
    width: 32px;
    height: 32px;
    stroke-width: 2;
  }

  media-controls:not([data-started]) .skip {
    display: none;
  }

  .menu-head .icon {
    width: 20px;
    height: 20px;
  }

  .big-play,
  .spinner {
    width: 56px;
    height: 56px;
  }

  media-controls[data-started] .big-play:not([data-paused]):not([data-ended]) {
    display: inline-flex;
  }

  vidcastx-menu {
    inset: 0;
    width: auto;
    min-width: 0;
    max-width: none;
    max-height: none;
    padding: 0;
    background: var(--surface-cover);
    border: 0;
    border-radius: 0;
  }

  .menu-head {
    height: 44px;
    margin: 0;
    padding: 0 0 0 16px;
    border-bottom: 1px solid var(--border);
    border-radius: 0;
  }

  .menu-head::after {
    content: none;
  }

  .menu-back {
    height: 44px;
    margin-inline-start: -16px;
    padding-inline-start: 16px;
  }

  .menu-close {
    display: inline-flex;
    width: 44px;
    height: 44px;
  }

  .menu-list {
    padding: 4px;
  }

  .menu-item {
    min-height: 40px;
  }

  .screen {
    gap: 8px;
    padding: 16px;
  }

  .screen:not(.end) > .icon {
    display: none;
  }

  .screen-words {
    gap: 2px;
    max-width: 268px;
  }

  .screen-title {
    font-size: 14px;
    line-height: 20px;
  }

  .screen-text {
    font-size: 12px;
    line-height: 18px;
  }

  .screen-action {
    margin-top: 4px;
  }

  .end {
    gap: 16px;
    padding: 12px;
  }

  .end-actions {
    gap: 8px;
    width: min(300px, 100%);
  }

  .end-button {
    height: 44px;
  }

  .end-next {
    flex: 1;
  }

  /* With "Up next" beside it, Replay keeps its icon and its name for screen readers. */
  .end-actions:has(.end-next) .vidcastx-end-replay {
    width: 44px;
    padding: 0;
    justify-content: center;
  }

  .end-actions:has(.end-next) .vidcastx-end-replay span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .end .vidcastx-cta-body {
    gap: 8px;
  }

  .end .vidcastx-cta-body p {
    font-size: 14px;
    line-height: 20px;
  }

  .end .vidcastx-cta-link {
    min-height: 36px;
  }

  .card {
    gap: 8px;
    padding: 4px 4px 4px 12px;
  }

  .vidcastx-cta {
    inset: 8px 8px auto;
    gap: 4px;
    max-width: none;
  }

  .vidcastx-cta .vidcastx-cta-body {
    flex: 1;
    gap: 8px;
  }

  .vidcastx-cta .vidcastx-cta-body p {
    flex: 1;
    font-size: 12px;
    line-height: 18px;
  }

  .vidcastx-resume,
  media-controls[data-started][data-visible] ~ .vidcastx-resume {
    bottom: 12px;
    left: 12px;
    width: min(300px, 100% - 24px);
  }

  .resume-words {
    flex: 1;
  }
}

media-container[data-layout="small"] {
  .chapter {
    display: none;
  }

  media-captions-button,
  media-pip-button {
    display: none;
  }

  .middle {
    gap: 20px;
  }

  .skip .icon {
    width: 28px;
    height: 28px;
  }

  .big-play,
  .spinner {
    width: 48px;
    height: 48px;
  }

  .big-play .icon {
    width: 20px;
    height: 20px;
  }

  .vidcastx-resume,
  media-controls[data-started][data-visible] ~ .vidcastx-resume {
    inset: auto 0 0;
    width: auto;
    max-width: none;
  }
}

/* A finger needs more than the line to hit. */
@media (pointer: coarse) {
  media-time-slider::before {
    content: "";
    position: absolute;
    inset: -20px 0 -6px;
  }

  .left,
  .right > media-fullscreen-button {
    position: relative;
    z-index: 1;
  }

  /* A tap focuses the container by script, which browsers ring as if a keyboard had. */
  media-container:focus-visible {
    outline: none;
    box-shadow: none;
  }
}

/* A screen over the video takes the controls with it: nothing to reach behind it. */
/* Reconnecting shows over the last frame: the bar stays, what sits in the middle goes. */
media-container:has(.vidcastx-live-screen[data-over]:not([hidden])) :is(.middle, media-buffering-indicator) {
  display: none;
}

media-container:has(.screen:not([hidden], .vidcastx-live-screen[data-over]))
  :is(media-controls, .card, vidcastx-menu, .menu-shield) {
  display: none;
}

/* "no-controls" (background loops): nothing over the picture but the screens that say what is wrong. */
media-container[data-no-controls] :is(media-controls, vidcastx-menu, .menu-shield, .vidcastx-resume) {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  media-controls {
    transition: none;
  }

  .spinner .icon {
    animation: none;
  }
}
`;

/** Captions, inside the media element's shadow root: white on a dark chip. */
export const CUE_CSS = `
video::cue {
  font-family: var(--media-font-family, Geist, ui-sans-serif, system-ui, sans-serif);
  font-size: var(--vidcastx-cue-size, 16px);
  line-height: 1.5;
  color: #ffffff;
  background-color: rgb(10 10 10 / 78%);
  /* A cue takes no padding; the outline stands in for it. */
  outline: 4px solid rgb(10 10 10 / 78%);
  visibility: var(--vidcastx-cue-visibility, visible);
}
`;

/**
 * Styles inside the DVR bar's shadow root: a live stream's timeline, filled up to the playhead,
 * with how far behind live it is beside the Live button.
 */
export const DVR_BAR_CSS = `
:host {
  position: relative;
  display: none;
  height: 12px;
  bottom: var(--vidcastx-dvr-bottom, 0px);
}

:host([data-active]) {
  display: block;
}

.slider {
  display: block;
  width: 100%;
  height: 12px;
  margin: 0;
  background: transparent;
  cursor: pointer;
  appearance: none;
}

.slider:focus-visible {
  outline: 2px solid var(--media-focus-ring-color, #ffffff);
  outline-offset: 2px;
  border-radius: 999px;
}

.slider::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(
    to right,
    var(--media-accent-color, #ff4d00) var(--vidcastx-dvr-progress, 100%),
    rgb(255 255 255 / 45%) var(--vidcastx-dvr-progress, 100%)
  );
}

.slider::-moz-range-track {
  height: 4px;
  border-radius: 2px;
  background: rgb(255 255 255 / 45%);
}

.slider::-moz-range-progress {
  height: 4px;
  border-radius: 2px;
  background: var(--media-accent-color, #ff4d00);
}

.slider::-webkit-slider-thumb {
  width: 12px;
  height: 12px;
  margin-top: -4px;
  border: 0;
  border-radius: 50%;
  background: var(--media-accent-color, #ff4d00);
  appearance: none;
}

.slider::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border: 0;
  border-radius: 50%;
  background: var(--media-accent-color, #ff4d00);
}

.behind {
  position: absolute;
  bottom: var(--vidcastx-dvr-label-bottom, -30px);
  left: var(--vidcastx-dvr-label-left, 126px);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 20px;
  white-space: nowrap;
  pointer-events: none;
}

:host([data-at-live]) .behind {
  display: none;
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
