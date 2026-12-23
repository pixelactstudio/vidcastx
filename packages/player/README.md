# @vidcastx/player

The video player of [Vidcastx](https://github.com/pixelactstudio/vidcastx), the self-hostable video platform. Give it a playback ID and your API's URL; it loads the video's playback metadata and plays the HLS stream.

- A web component, `<vidcastx-player>`, and a React wrapper, `@vidcastx/player/react`
- Calls to action over the video and on the end screen, from the video's settings
- `@vidcastx/player/embed`, a typed helper for driving an `<iframe>` embed through its postMessage API
- HLS through hls.js wherever Media Source Extensions work, the browser's own HLS elsewhere (iOS)
- Chapters marked on the timeline and listed from the chapter's name in the bar
- Storyboard thumbnails while scrubbing
- A settings menu with captions (every track of the stream), audio track, quality and playback speed
- Three layouts by the player's width; in small players menus cover the picture
- A resume prompt, an end screen and messages for everything that can go wrong
- Keyboard shortcuts, picture-in-picture, fullscreen
- Always dark, themed with CSS variables
- Live streams: a live badge, a DVR seek bar, waiting and ended screens, reconnection after a drop, then the recording
- Counts one view per page load when playback starts
- Built on [Video.js v10](https://videojs.org) (Apache-2.0); every control is reachable by keyboard and labelled

## Install

```sh
npm install @vidcastx/player
```

```js
import "@vidcastx/player";
```

```html
<vidcastx-player playback-id="pb_abc123" api-url="https://api.example.com"></vidcastx-player>
```

Or without a bundler, from one script tag (pin the version you tested):

```html
<script src="https://cdn.jsdelivr.net/npm/@vidcastx/player@0.1.0/dist/cdn/vidcastx-player.js"></script>
<vidcastx-player playback-id="pb_abc123" api-url="https://api.example.com"></vidcastx-player>
```

The CDN file registers the element and exposes the module as the global `VidcastxPlayer`.

## Attributes

| Attribute           | Description                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `playback-id`       | The video's playback ID (`pb_…`). Required.                                                                  |
| `api-url`           | Your Vidcastx API, such as `https://api.example.com`. Required.                                              |
| `token`             | The playback token of a signed (private) video, from `POST /api/v1/videos/{id}/playback-token`.              |
| `start-time`        | Where to start: seconds (`90`), a clock (`1:30`) or units (`1m30s`).                                         |
| `autoplay`          | Start playing once loaded. Browsers allow it only when `muted` is set too, or after an interaction.          |
| `muted`             | Start muted.                                                                                                 |
| `loop`              | Play again from the start at the end.                                                                        |
| `poster`            | An image URL that replaces the video's poster.                                                               |
| `end-time`          | Where to pause, in the same forms as `start-time`.                                                           |
| `default-captions`  | A caption language to turn on at load (`en`, `pt-br`), or `off`.                                             |
| `accent-color`      | The controls' accent colour, as hex.                                                                         |
| `no-controls`       | Hide the controls.                                                                                           |
| `preload`           | `none`, `metadata` or `auto` (videos; live streams always load in full).                                     |
| `max-resolution`    | The highest rendition automatic quality picks, such as `720`.                                                |
| `playback-rate`     | The speed to start at, `0.25` to `4`.                                                                        |
| `disable-tracking`  | Count no view.                                                                                               |
| `disable-viewer-id` | Count the view without storing a viewer ID in local storage.                                                 |
| `end-screen`        | Show Replay when the video ends.                                                                             |
| `next-playback-id`  | Add "Up next" to the end screen for this video; `next-title` labels it, `next-token` signs it.               |
| `menu-action`       | Add a row with this label, such as `Report`, at the end of the settings menu. Picking it fires `menuaction`. |
| `menu-links`        | Rows above it that act at once, such as `Copy link`: one label per line. Each fires `menuaction`.            |
| `resume-time`       | Offer to continue from here (same forms as `start-time`), until the viewer answers or starts the video.      |
| `no-title`          | Leave the title off the top of a wide player, for a page that shows it itself.                               |

Each attribute has a matching property (`playbackId`, `apiUrl`, `token`, `startTime`, `endTime`, `autoplay`, `muted`, `loop`, `poster`, `defaultCaptions`, `accentColor`); the others are read from the attribute. Changing `playback-id`, `api-url` or `token` loads the video again.

## Properties and methods

| Member                            | Description                                                                       |
| --------------------------------- | --------------------------------------------------------------------------------- |
| `play()`, `pause()`               | Start and pause playback.                                                         |
| `seekTo(seconds, { play })`       | Jump to a time; starts playing unless `play: false`.                              |
| `currentTime`                     | The playhead in seconds. Setting it seeks.                                        |
| `volume`, `muted`, `playbackRate` | Volume (0 to 1), mute and speed; all can be set.                                  |
| `duration`, `paused`              | Read-only playback state (`duration` is `Infinity` for live).                     |
| `metadata`                        | The loaded playback metadata, or `null`.                                          |
| `chapters`                        | The chapters, in order: `{ index, startTime, endTime, title }`.                   |
| `reload()`                        | Load the video again, keeping its place, for example after its token was renewed. |
| `liveState`                       | A live stream's state (see Live streams), or `null` for videos.                   |
| `transport`                       | How a live stream plays: `webrtc`, `hls`, or `null`.                              |

## Events

| Event                        | Description                                                                                                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `play`                       | Playback started.                                                                                                                                                                             |
| `pause`                      | Playback paused.                                                                                                                                                                              |
| `ended`                      | Playback reached the end.                                                                                                                                                                     |
| `timeupdate`                 | The playhead moved. `event.currentTime` and `event.duration` (seconds).                                                                                                                       |
| `seeking`, `seeked`          | A jump to another time started and ended.                                                                                                                                                     |
| `waiting`, `playing`         | Playback stopped to buffer, and runs again.                                                                                                                                                   |
| `ratechange`, `volumechange` | Speed, volume or mute changed.                                                                                                                                                                |
| `qualitychange`              | The picture switched rendition: `event.width`, `event.height`.                                                                                                                                |
| `milestone`                  | Playback passed 25, 50, 75 or 100 percent of a video, once each per load: `event.percent`, `event.currentTime`.                                                                               |
| `next`                       | The viewer picked "Up next": `event.playbackId`. Cancelable: `preventDefault()` to navigate yourself instead of loading it in place.                                                          |
| `chapterchange`              | Playback entered another chapter. `event.chapter` is the chapter, or `null` before the first one.                                                                                             |
| `livestatechange`            | A live stream changed state: `event.state`.                                                                                                                                                   |
| `calltoaction`               | The viewer clicked a call to action's button: `event.id`, `event.placement` (`overlay` or `end`), `event.url`. The link opens in a new tab.                                                   |
| `menuaction`                 | The viewer picked a `menu-action` or `menu-links` row; `event.label` says which.                                                                                                              |
| `resumechoice`               | The viewer answered the `resume-time` prompt: `event.resume`, `event.time`. On Resume the player plays from there.                                                                            |
| `error`                      | Nothing can be played. `event.code` (`not-found`, `needs-token`, `bad-token`, `not-ready`, `unavailable`, `invalid-attributes`, `playback`) and `event.message`, which the player also shows. |

The events are `VidcastxTimeUpdateEvent`, `VidcastxChapterChangeEvent`, `VidcastxLiveStateEvent`, `VidcastxCallToActionEvent`, `VidcastxMenuActionEvent`, `VidcastxResumeChoiceEvent` and `VidcastxErrorEvent`, all exported.

## Embeds

`@vidcastx/player/embed` controls an `<iframe>` of the web app's `/embed/` page from the page that frames it:

```ts
import { VidcastxEmbed } from "@vidcastx/player/embed";

const frame = document.querySelector("iframe");
if (frame) {
  const embed = new VidcastxEmbed(frame);
  embed.on("ended", () => showNextLesson());
  embed.seek(30);
}
```

It checks each message's origin and frame, and holds commands until the embed is ready. See the [embed guide](https://vidcastx.damnlabs.com/docs/guides/embed-the-player#or-use-the-helper).

## Recovery and renewed tokens

Segment URLs in the playlist are presigned and expire (two hours by default). When storage refuses one, or a network error outlasts three retries, the player asks the API for fresh playback metadata and picks up at the same time, playing if it was; it does this twice in a row at most. A master playlist that does not load is handled the same way; after that the player shows an error with "Try again". Network retries, decoder recoveries and reloads are counted again once the video plays on for 10 seconds, so a long video survives more than a few blips.

Changing `token` (or calling `reload()`) on the same video keeps the viewer's place. When a signed video's token has expired, the player reports `error` with the code `bad-token`; set a new `token` and it continues where it stopped.

## Live streams

A live stream's playback ID plays in live mode: a **Live** badge that jumps back to the live edge and no duration; a waiting screen until the stream starts, after which it plays by itself (muted players, because of browsers' autoplay rules); reconnection after a short drop, with growing waits (1, 2, 4, 8, then 15 seconds); an ended screen that switches to the recording once it is ready; and a disabled screen. The `liveState` property and `data-live-state` attribute (`waiting`, `live`, `reconnecting`, `ended`, `disabled`, `recording`) follow it, and `livestatechange` fires on each change. When the stream offers WebRTC (`webrtcUrl` in its metadata), the player plays over WebRTC (WHEP, native `RTCPeerConnection`), under a second behind live, and falls back to HLS when the request fails or no connection forms within 10 seconds; `transport` and `data-transport` say which.

A stream with a DVR window (`dvrWindowSeconds` on the live stream) also shows a seek bar. It covers the part of the stream the viewer can go back to (its start moves forward as the window slides) and shows how far behind live the viewer is (`-1:05`), nothing at the live edge. The **Live** badge goes back to live. The bar is `<vidcastx-dvr-bar>`, with `data-behind-live` (whole seconds) and `data-at-live` attributes; its `slider` and `label` parts can be styled with `::part()`, and `--vidcastx-dvr-bottom` moves it up or down.

## React

```tsx
import { useRef } from "react";

import { VidcastxPlayer, type VidcastxPlayerHandle } from "@vidcastx/player/react";

export function Watch({ token }: { token?: string }) {
  const player = useRef<VidcastxPlayerHandle>(null);
  return (
    <VidcastxPlayer
      ref={player}
      playbackId="pb_abc123"
      apiUrl="https://api.example.com"
      token={token}
      onChapterChange={(chapter) => console.log(chapter?.title)}
    />
  );
}
```

The component is safe to render on the server: it loads the player code on the client, after hydration. Its `ref` gives `seekTo`, `play`, `pause` and the `element`.

## Theming

Set CSS variables on the element or any ancestor.

| Variable                    | Changes                                                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `--media-accent-color`      | The played part of the timeline, and call to action buttons unless `--vidcastx-button-color` is set. `#ff4d00` by default. |
| `--vidcastx-button-color`   | Call to action buttons.                                                                                                    |
| `--media-accent-text-color` | Text on those buttons. Black or white by default, whichever reads better.                                                  |
| `--media-border-radius`     | The player's corners. 12px by default.                                                                                     |
| `--media-font-family`       | The interface font. Geist when the page has it, else the system font.                                                      |
| `--media-focus-ring-color`  | The keyboard focus ring.                                                                                                   |
| `--media-object-fit`        | How the video fills the player, such as `contain` or `cover`.                                                              |
| `--vidcastx-aspect-ratio`   | The player's aspect ratio. The video's own by default.                                                                     |
| `--vidcastx-background`     | Behind the video and the player's messages. `#0a0a0a` by default.                                                          |
| `--vidcastx-surface`        | Menus and cards. `--vidcastx-surface-raised` colors the buttons on them.                                                   |
| `--vidcastx-border`         | Borders of menus, cards and their buttons.                                                                                 |
| `--vidcastx-text`           | Text. `--vidcastx-text-muted` colors secondary text.                                                                       |
| `--vidcastx-live-color`     | The dot of the Live button at the live edge.                                                                               |

The player is as wide as its container and as tall as the aspect ratio makes it. Give it a height to fill a box instead.

## Keyboard

With the player focused: Space or `k` play and pause, `m` mutes, `f` fullscreen, `c` captions, `i` picture-in-picture, Left and Right (or `j` and `l`) seek 10 seconds, Up and Down change the volume, `0`–`9` jump to a tenth of the video, `<` and `>` change the speed.

## Content Security Policy

Allow your API in `connect-src` and `media-src`, your storage (where segments, posters and storyboards are presigned) in `connect-src`, `media-src` and `img-src`, plus `media-src blob:` and `worker-src blob:` for hls.js.

## Develop

```sh
pnpm --filter @vidcastx/player dev    # the test page on http://localhost:4003
pnpm --filter @vidcastx/player build  # dist/ (npm) and dist/cdn/ (script tag)
pnpm --filter @vidcastx/player test
```

The test page plays a public and a signed video and a live stream from a running API: fill in the API URL, the playback IDs and a token, or pass them in the query string (`?api=…&public=pb_…&signed=pb_…&token=…&live=pb_…`).

## License

MIT
