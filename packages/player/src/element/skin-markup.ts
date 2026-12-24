import { iconMarkup } from "./icons";

const TIMELINE = `
<media-time-slider class="timeline" label="Seek">
  <media-time-slider-chapters>
    <template>
      <div class="segment">
        <media-slider-track><media-slider-buffer></media-slider-buffer><media-slider-fill></media-slider-fill></media-slider-track>
      </div>
    </template>
  </media-time-slider-chapters>
  <media-slider-thumb></media-slider-thumb>
  <media-slider-preview>
    <media-slider-thumbnail></media-slider-thumbnail>
    <div class="preview-words">
      <media-time-slider-chapter-title></media-time-slider-chapter-title>
      <media-slider-value type="pointer"></media-slider-value>
    </div>
  </media-slider-preview>
</media-time-slider>`;

const POSITION = `
<div class="time">
  <span><media-time type="current"></media-time> / <media-time type="duration"></media-time></span>
  <span class="chapter" hidden>
    <span aria-hidden="true">·</span>
    <button type="button" class="chapter-button" aria-haspopup="menu" aria-expanded="false">
      <span class="chapter-name"></span>${iconMarkup("chevron-right")}
    </button>
  </span>
</div>`;

const LIVE_BUTTON = `<media-live-button class="live"><span class="dot"></span>Live</media-live-button>`;

const playIcons = `${iconMarkup("play")}${iconMarkup("pause")}`;

/** The player's hotkeys (the README's list) and what a tap on the picture does. */
const INPUTS = `
<media-gesture type="tap" action="togglePaused" pointer="mouse"></media-gesture>
<media-gesture type="tap" action="toggleControls" pointer="touch"></media-gesture>
<media-gesture type="doubletap" action="seekStep" value="-10" region="left" pointer="touch"></media-gesture>
<media-gesture type="doubletap" action="toggleFullscreen" region="center"></media-gesture>
<media-gesture type="doubletap" action="seekStep" value="10" region="right" pointer="touch"></media-gesture>
<media-hotkey keys="Space" action="togglePaused"></media-hotkey>
<media-hotkey keys="k" action="togglePaused"></media-hotkey>
<media-hotkey keys="m" action="toggleMuted"></media-hotkey>
<media-hotkey keys="ArrowRight" action="seekStep" value="10"></media-hotkey>
<media-hotkey keys="ArrowLeft" action="seekStep" value="-10"></media-hotkey>
<media-hotkey keys="l" action="seekStep" value="10"></media-hotkey>
<media-hotkey keys="j" action="seekStep" value="-10"></media-hotkey>
<media-hotkey keys="ArrowUp" action="volumeStep" value="0.05"></media-hotkey>
<media-hotkey keys="ArrowDown" action="volumeStep" value="-0.05"></media-hotkey>
<media-hotkey keys="0-9" action="seekToPercent"></media-hotkey>
<media-hotkey keys="Home" action="seekToPercent" value="0"></media-hotkey>
<media-hotkey keys="End" action="seekToPercent" value="100"></media-hotkey>
<media-hotkey keys="&gt;" action="speedUp"></media-hotkey>
<media-hotkey keys="&lt;" action="speedDown"></media-hotkey>
<media-hotkey keys="f" action="toggleFullscreen"></media-hotkey>
<media-hotkey keys="c" action="toggleSubtitles"></media-hotkey>
<media-hotkey keys="i" action="togglePictureInPicture"></media-hotkey>
<media-status-announcer></media-status-announcer>`;

/** Everything the skin draws, for a video or for a live stream. */
export function skinMarkup(live: boolean): string {
  return `
<media-container>
  <slot></slot>
  <media-poster><img alt="" decoding="async"></media-poster>
  <span class="sound-only chip" aria-hidden="true">${iconMarkup("audio")}</span>
  <media-buffering-indicator><span class="spinner chip">${iconMarkup("spinner")}</span></media-buffering-indicator>
  <media-controls>
    <div class="shade shade-top"></div>
    <div class="shade shade-bottom"></div>
    <div class="title-bar"><media-title></media-title></div>
    <div class="middle">
      ${live ? "" : `<media-seek-button class="skip chip" seconds="-10">${iconMarkup("back")}</media-seek-button>`}
      <media-play-button class="big-play chip">${playIcons}</media-play-button>
      ${live ? "" : `<media-seek-button class="skip chip" seconds="10">${iconMarkup("forward")}</media-seek-button>`}
    </div>
    <div class="bar">
      <div class="timeline-row">${live ? '<slot name="dvr"></slot>' : TIMELINE}</div>
      <div class="buttons">
        <div class="left">
          <media-play-button class="control">${playIcons}</media-play-button>
          <media-mute-button class="control" commandfor="volume">${iconMarkup("volume")}${iconMarkup("volume-low")}${iconMarkup("volume-off")}</media-mute-button>
          <media-volume-popover id="volume" open-on-hover delay="200" close-delay="100" side="top">
            <media-volume-slider orientation="vertical" thumb-alignment="edge" label="Volume">
              <media-slider-track><media-slider-fill></media-slider-fill></media-slider-track>
              <media-slider-thumb></media-slider-thumb>
            </media-volume-slider>
          </media-volume-popover>
          ${live ? LIVE_BUTTON : POSITION}
        </div>
        <div class="right">
          <div class="tools">
            <media-captions-button class="control"><span>CC</span></media-captions-button>
            <button type="button" class="control settings" aria-label="Settings" aria-haspopup="menu" aria-expanded="false" hidden>${iconMarkup("settings")}</button>
            <media-pip-button class="control">${iconMarkup("pip")}</media-pip-button>
          </div>
          <media-fullscreen-button class="control">${iconMarkup("fullscreen")}${iconMarkup("fullscreen-exit")}</media-fullscreen-button>
        </div>
      </div>
    </div>
  </media-controls>
  <div class="menu-shield" hidden></div>
  <vidcastx-menu></vidcastx-menu>
  ${INPUTS}
</media-container>`;
}
