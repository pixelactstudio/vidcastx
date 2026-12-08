# VidcastX live streaming: decision Q6, batches L1–L14

Approved 2026-12-08. Live streaming is now in scope: a developer creates a live stream through the API, streams to it from OBS (or FFmpeg, or later a browser), viewers watch it through the same playback URLs and player as on-demand videos, and when the stream ends its recording becomes a normal video.

Live comes after the feature batches it reuses (B1 for `externalId` and `passthrough`, B8 for the player) and, like every batch, it is built test-first at the seams agreed in Q5 and is done only when its unit, integration and system tests pass in CI. Test suite and CI plan: see the document "VidcastX test suite and CI: decisions Q4–Q5, batches T1–T8".

Each section is ready to become one issue once the workspace has room under Linear's free-plan issue limit.

## How it works

```
 OBS / FFmpeg (RTMP, SRT)          browser (WHIP, L10)
              \                     /
               v                   v
 +---------------------------------------------+
 | MediaMTX (MIT): ingest only                 |
 |  - asks the API "is this key valid?"        |---> API POST /internal/live/auth
 |  - tells the API "online" / "offline"       |---> API POST /internal/live/events
 |  - records fMP4 to a shared volume (L7)     |
 +---------------------------------------------+
               | RTSP, inside the Docker network
               v
 +---------------------------------------------+
 | workers/live (new): FFmpeg                  |
 |  - quality ladder, or passthrough copy      |
 |  - 2 s HLS segments, sliding window on disk |
 |  - serves them over internal HTTP           |
 +---------------------------------------------+
               | internal HTTP
               v
 API /api/v1/playback/:playbackId/...   (same URLs as on-demand)
  - live playlists cached 1 s, segments immutable
  - public or signed playback, like videos
               |
               v
 viewers: @vidcastx/player, watch page, embed

 stream ends -> recording -> raw/ in S3 -> existing transcode pipeline -> video
```

**Why MediaMTX:** MIT licensed (VidcastX is MIT), a single binary, and it speaks RTMP, SRT, WebRTC (WHIP and WHEP) and LL-HLS. It handles ingest and recording; the quality ladder stays in our FFmpeg worker so live and on-demand output look the same. Rejected: OvenMediaEngine (AGPL-3.0). Fallback if MediaMTX falls short: SRS (MIT).

**Off by default.** Live runs as a `live` profile in the compose files: self-hosters who don't need it run nothing extra. It opens public ports (RTMP 1935/tcp, SRT 8890/udp, later WebRTC), which the self-hosting docs must explain.

## Order

| Milestone                                 | #   | Title                                              | Blocked by |
| ----------------------------------------- | --- | -------------------------------------------------- | ---------- |
| 5 · Live: go live from OBS                | L1  | Live streams: API, data and webhooks               | B1         |
|                                           | L2  | Ingest: MediaMTX with key checks and status events | L1         |
|                                           | L3  | Live worker: FFmpeg ladder and passthrough         | L2         |
|                                           | L4  | Live playback through the API                      | L3         |
|                                           | L5  | Player: live mode                                  | L4, B8     |
|                                           | L6  | Dashboard: live stream pages                       | L4, L5     |
| 6 · Live: recording and replay            | L7  | Recording becomes a video, with a reconnect window | L3         |
|                                           | L8  | DVR: seek back during the stream                   | L4         |
| 7 · Live: low latency, browser, simulcast | Q6  | How to package low-latency HLS                     | –          |
|                                           | L9  | Low-latency HLS                                    | Q6, L4     |
|                                           | L10 | Go live from the browser (WHIP)                    | L2, L6     |
|                                           | L11 | Simulcast to other platforms                       | L3         |
| 8 · Live: captions, WebRTC, scale         | L12 | Live captions                                      | L3, B12    |
|                                           | L13 | Sub-second playback over WebRTC (WHEP)             | L4, L5     |
|                                           | L14 | More than one live server                          | L3, L4     |

Milestone 5 is the first useful release ("go live from OBS, watch in the player"). Milestone 6 makes it complete for most users. Milestones 7 and 8 are additions, in that order.

## Not in scope for live

Server-side ad insertion, DRM, per-viewer live analytics, codecs other than H.264 and AAC, and live clipping (clips were not approved).

---

> > > ## L1 · Live streams: API, data and webhooks

**Labels:** Feature, ready-for-agent. **Blocked by:** B1. **Milestone:** 5.

**What to build**

- A `live_stream` table:
  - ID `ls_…`, organization, name, folder, visibility
  - stream key stored as a SHA-256 hash, shown once on create and on reset
  - its own playback ID `pb_…`, `public` or `signed` like videos
  - status: `idle`, `connected` (encoder connected, no output yet), `active` (viewers can watch), `disconnected` (inside the reconnect window), `disabled`
  - mode: `standard` (quality ladder) or `passthrough` (the encoder's stream as-is, cheapest)
  - settings: reconnect window (default 60 s), recording on or off, `externalId`, `passthrough`
- A `live_session` table: one row per time the stream goes live (start, end, end reason, the recording's video ID).
- Routes under `/v1/live-streams`: create, list (filters and cursor paging like B1), get, update, delete, `reset-stream-key`, `disable`, `enable`, `complete` (end the current session now), and `sessions`.
- Webhooks: `live_stream.created`, `.connected`, `.active`, `.disconnected`, `.idle`, `.disabled`, `.updated`, `.deleted`, and `live_session.ended`.
- `LIVE_ENABLED` (off by default; the routes answer 404 when off) and `LIVE_MAX_STREAMS_PER_ORG`.
- OpenAPI and the docs reference cover every route.

**Done when**

- [ ] Integration tests cover every route, the key reset, the limits and the webhooks.
- [ ] The response never contains the key hash (`response-hygiene.md`).
- [ ] The migration ships in the same commit as the schema.

> > >

> > > ## L2 · Ingest: MediaMTX with key checks and status events

**Labels:** Feature, ready-for-agent. **Blocked by:** L1. **Milestone:** 5.

**What to build**

- A `mediamtx` service in `docker-compose.yml` and `docker-compose.prod.yml` (`live` profile), with a committed `mediamtx.yml`: RTMP and SRT on, everything else off, `authMethod: http` pointing at the API.
- The stream key carries the stream ID and the secret, so the MediaMTX path is `live/<stream id>` and the secret never appears in paths, logs or file names. Settle the exact format in this batch with a test for each of OBS, FFmpeg over RTMP and FFmpeg over SRT.
- `POST /internal/live/auth`: allows `publish` only for a valid key on an enabled stream that isn't already live, and allows `read` only from the live worker. Rate limited like `/internal/token`.
- `POST /internal/live/events`, called by MediaMTX's `runOnOnline` and `runOnOffline` hooks: moves the stream between statuses and opens and closes sessions.
- A reconciliation cron that reads MediaMTX's control API every few seconds and fixes any missed event, the way the stale-job reaper does for transcodes.
- RTMPS when a certificate is configured.
- Docs: an OBS guide (server URL, key, recommended settings: 2 s keyframes, CBR, H.264, AAC), and the ports a self-hoster must open.

**Done when**

- [ ] A system test pushes a generated stream with FFmpeg: a valid key connects, a wrong key is refused, the stream goes `connected`, then `idle` after it stops.

**Agent notes**

- MediaMTX reference config: `mediamtx.yml` in the bluenviron/mediamtx repository (session scratch copy was in `/tmp`, re-download it). Relevant keys: `authMethod`, `authHTTPAddress`, `api`/`apiAddress` (control API on 9997), `rtmpAddress` :1935, `srtAddress` :8890, path hooks `runOnOnline` / `runOnOffline` (env `MTX_PATH`, `MTX_QUERY`, `MTX_SOURCE_TYPE`).
- Pin the image (`bluenviron/mediamtx:<version>`; the `-ffmpeg` variant is not needed for ingest).

> > >

> > > ## L3 · Live worker: FFmpeg ladder and passthrough

**Labels:** Feature, ready-for-agent. **Blocked by:** L2. **Milestone:** 5.

**What to build**

- A new `workers/live` (Node, like the transcoder) and a BullMQ `live` queue: the API enqueues one job when a stream goes online.
- The job pulls the stream from MediaMTX over RTSP and runs FFmpeg:
  - `standard`: the same H.264 ladder as on-demand (capped at the input's resolution), 2 s segments, keyframes aligned
  - `passthrough`: copy, no re-encode
  - a sliding window of segments on local disk, old ones deleted
- It serves playlists and segments over internal HTTP only, and registers which worker owns which stream in Redis.
- The stream turns `active` when the first segments exist. FFmpeg is restarted if it crashes mid-session; the job ends on `offline`.
- `LIVE_MAX_STREAMS_PER_WORKER`; a health endpoint; heartbeats like the transcoder.

**Done when**

- [ ] Unit tests cover the FFmpeg arguments per mode and input.
- [ ] An integration test with real FFmpeg and a MediaMTX container produces playable HLS for both modes and recovers from an FFmpeg crash.

**Agent notes**

- Reuse the transcoder's ladder in `workers/transcoder/src/ffmpeg/variants.ts` and its argument builders (`args.ts`) where they fit; move shared parts to a package rather than copying.

> > >

> > > ## L4 · Live playback through the API

**Labels:** Feature, ready-for-agent. **Blocked by:** L3. **Milestone:** 5.

**What to build**

- `/api/v1/playback/:playbackId/...` resolves a live stream's playback ID as well as a video's. Same URL shapes, so players need nothing new.
- The API proxies playlists and segments from the worker that owns the stream. Live playlists are cached for 1 s; segments are immutable.
- Signed live streams need a `?token=` exactly like signed videos.
- Playback metadata gains `live: true` and the stream status.
- Clear answers when not live: idle, disabled, or ended with a link to the recording once it exists (L7).
- Works with the CDN delivery mode from B6.

**Done when**

- [ ] Integration tests cover public and signed playback, idle and disabled streams, and caching headers.
- [ ] The system test from L2 now also plays the stream with FFmpeg as the viewer.

**Agent notes**

- Current playback code: `apps/api/src/modules/v1/playback/` (`service.ts` `findPlayable`, `playlist.ts`).

> > >

> > > ## L5 · Player: live mode

**Labels:** Feature, ready-for-agent. **Blocked by:** L4, B8. **Milestone:** 5.

**What to build**

In `@vidcastx/player`, when metadata says `live: true`:

- a live badge and a "go to live" control; no duration
- a waiting screen while the stream is idle, and an ended screen that switches to the recording when it is ready
- automatic reconnection after a short drop
- the watch page and embed use it unchanged

**Done when**

- [ ] Browser tests play a live test stream, show the idle and ended screens, and recover from a drop.

> > >

> > > ## L6 · Dashboard: live stream pages

**Labels:** Feature, ready-for-agent. **Blocked by:** L4, L5. **Milestone:** 5.

Functional pages only; the visual redesign comes later with the rest of the UI.

**What to build**

- A live streams list and a create form.
- A stream page:
  - server URL and stream key, revealed on demand, with copy buttons and a reset
  - OBS settings to copy
  - status and health: bitrate, frame rate, resolution, keyframe interval
  - a preview player
  - sessions with their recordings
  - enable, disable and end now

**Done when**

- [ ] Component tests cover the pages.
- [ ] A Playwright system test creates a stream, pushes to it with FFmpeg and sees it go live in the dashboard.

> > >

> > > ## L7 · Recording becomes a video, with a reconnect window

**Labels:** Feature, ready-for-agent. **Blocked by:** L3. **Milestone:** 6.

**What to build**

- MediaMTX records each live stream to fMP4 segments on a volume shared with the live worker.
- An encoder that drops and comes back within the reconnect window (default 60 s) continues the same session and the same recording.
- When the session ends, the worker joins the segments without re-encoding, uploads the file to `raw/`, and creates a video in the stream's folder with its visibility, linked to the session. The existing pipeline transcodes it, so it gets the poster, preview, captions and AI like any upload.
- `live_session.ended` carries the video ID; the stream's playback ID points viewers to it after the stream.
- Local segments are deleted once uploaded; a disk check refuses new sessions when the volume is nearly full.

**Done when**

- [ ] The live system test ends a stream and the recording becomes a `ready` video that plays.
- [ ] A drop within the window yields one recording; a drop after it yields two sessions.

> > >

> > > ## L8 · DVR: seek back during the stream

**Labels:** Feature, ready-for-agent. **Blocked by:** L4. **Milestone:** 6.

**What to build**

- A per-stream DVR window (off, or up to a server-wide maximum such as 4 h).
- The worker keeps that much on disk and the playlist covers the window, so viewers can seek back and return to live.
- The player shows the seekable range.

**Done when**

- [ ] Integration tests check the playlist window and the disk cleanup.
- [ ] A browser test seeks back and returns to live.

> > >

> > > ## Q6 · How to package low-latency HLS

**Labels:** wayfinder:prototype. **Assignee:** owner (decision after a prototype). **Unblocks:** L9.

Low-latency HLS needs partial segments and blocking playlist requests, which our FFmpeg worker does not produce.

**Options**

- **A. FFmpeg publishes each rendition back into MediaMTX, which packages LL-HLS** (it already can, `hlsVariant: lowLatency`). The API builds the master playlist and proxies MediaMTX. Least new code; needs a prototype to check renditions stay aligned.
- **B. Low latency only in passthrough mode**: MediaMTX packages the encoder's stream directly. Simple and fast, but one quality only.
- **C. Another packager** (for example GStreamer) that writes LL-HLS from our ladder. Most control, most work.

**Prototype:** build A and B against a test stream, measure latency and stability, and recommend.

> > >

> > > ## L9 · Low-latency HLS

**Labels:** Feature, ready-for-agent after Q6. **Blocked by:** Q6, L4. **Milestone:** 7.

**What to build**

- A per-stream latency setting: `standard` or `low`.
- Low-latency playback through the API using the Q6 approach, with blocking playlist requests passed through correctly.
- The player tunes itself for low latency.

**Done when**

- [ ] The system test measures latency from a timestamp burned into the test stream against `EXT-X-PROGRAM-DATE-TIME`, and it stays under an agreed target (proposed: 5 s).

> > >

> > > ## L10 · Go live from the browser (WHIP)

**Labels:** Feature, ready-for-agent. **Blocked by:** L2, L6. **Milestone:** 7.

**What to build**

- A dashboard page that streams the camera and microphone (or a screen) from the browser over WHIP to MediaMTX.
- A short-lived publish token from the API instead of the stream key, checked by `/internal/live/auth`.
- Compose and docs for the WebRTC ports, and optional TURN (coturn) for viewers behind strict NAT.
- Third-party apps can use the same token flow (documented).

**Done when**

- [ ] A Playwright test with Chromium's fake camera goes live and the stream plays.

> > >

> > > ## L11 · Simulcast to other platforms

**Labels:** Feature, ready-for-agent. **Blocked by:** L3. **Milestone:** 7.

**What to build**

- Per-stream simulcast targets: an RTMP or RTMPS URL and key (YouTube, Twitch, any other server), added through the API and dashboard.
- Target keys encrypted at rest with a dedicated key from `env.ts`; never returned in full.
- The live worker forwards the input to each target without re-encoding, reports each target's status and retries a dropped target.
- Webhooks for target state changes.

**Done when**

- [ ] An integration test simulcasts to a second MediaMTX container and checks the stream arrives.

> > >

> > > ## L12 · Live captions

**Labels:** Feature, needs a spike. **Blocked by:** L3, B12. **Milestone:** 8.

**What to build**

- Speech-to-text on rolling audio chunks through the configured OpenAI-compatible provider, a few seconds behind live.
- A WebVTT subtitles track in the live HLS output.
- The recording keeps its normal, full-quality AI captions afterwards.
- Opt-in per stream, since it costs money per minute.

**Spike first:** measure delay and cost with a hosted and a local model, then confirm the design with the owner.

> > >

> > > ## L13 · Sub-second playback over WebRTC (WHEP)

**Labels:** Feature, ready-for-agent. **Blocked by:** L4, L5. **Milestone:** 8.

**What to build**

- An opt-in per stream: viewers can watch over WebRTC from MediaMTX's WHEP endpoint, with read access checked by `/internal/live/auth` and a playback token.
- The player prefers WebRTC when it is offered and falls back to HLS.
- Docs state the limits: WebRTC is not cached by a CDN, so it suits small audiences.

**Done when**

- [ ] A browser test plays over WebRTC and falls back to HLS when WebRTC is blocked.

> > >

> > > ## L14 · More than one live server

**Labels:** Feature, ready-for-agent. **Blocked by:** L3, L4. **Milestone:** 8.

**What to build**

- Several MediaMTX servers and live workers in one install.
- The API places each stream on an ingest server and shows that server's URL; the live workers pick up work from the queue as today.
- Playback is routed to whichever worker owns the stream (the Redis registry from L3).
- Docs for running live on separate machines.

**Done when**

- [ ] A system test with two ingest servers and two workers runs two streams at once and plays both.

> > >
