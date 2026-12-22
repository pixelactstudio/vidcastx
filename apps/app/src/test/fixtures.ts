import type { LiveStream, LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import type { SystemStatus } from "#app/features/settings/api/system-status";
import type { VideoDetail } from "#app/features/videos/types";

/** A ready, private video as `GET /v1/videos/:id` returns it. */
export function videoDetail(overrides: Partial<VideoDetail> = {}): VideoDetail {
  return {
    id: "vid_weekly",
    title: "Weekly sync",
    description: "Notes from the weekly sync",
    externalId: null,
    passthrough: null,
    folderId: null,
    visibility: "private",
    pinned: false,
    status: "ready",
    playbackId: "pb_weekly",
    playbackPolicy: "signed",
    duration: 600,
    resolution: "1920x1080",
    aspectRatio: "16:9",
    views: 0,
    scheduledAt: null,
    publishedAt: new Date("2026-12-02T10:00:00Z"),
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    deletedAt: null,
    keepSource: false,
    sourceDeletedAt: null,
    aiEnabled: null,
    aiLanguage: null,
    failureReason: null,
    failureCode: null,
    canEdit: true,
    deletesAt: null,
    thumbnailUrl: "https://cdn.example.test/weekly.jpg",
    previewUrl: null,
    playbackUrl: null,
    progress: null,
    transcode: null,
    source: null,
    renditions: [],
    encodingPreset: null,
    customPoster: false,
    uploadedBy: null,
    takenDownBy: null,
    notifyWhenReady: false,
    hasVideo: true,
    mp4Support: null,
    maxResolution: null,
    codecs: [],
    encrypted: false,
    posterTime: null,
    clipOf: null,
    clipStart: null,
    clipEnd: null,
    staticRenditions: [],
    replacement: null,
    tags: [],
    metadata: {},
    audioDescription: null,
    accessibility: { captions: "none", transcript: false, audioDescription: null, complete: false },
    reviewStatus: null,
    takenDownAt: null,
    takedownReason: null,
    ...overrides,
  };
}

/** An idle, private live stream as `GET /v1/live-streams/:id` returns it (never with its key). */
export function liveStream(overrides: Partial<LiveStream> = {}): LiveStream {
  return {
    id: "ls_V1StGXR8Z5jdHi6BmyT2a",
    name: "Town hall",
    folderId: null,
    visibility: "private",
    status: "idle",
    mode: "standard",
    latency: "standard",
    playbackId: "pb_townhall",
    playbackPolicy: "signed",
    playbackUrl: "https://api.example.test/api/v1/playback/pb_townhall/master.m3u8",
    ingest: {
      rtmpUrl: "rtmp://live.example.test:1935/live",
      rtmpsUrl: null,
      srtUrl: "srt://live.example.test:8890",
      serverId: "default",
    },
    reconnectWindowSeconds: 60,
    dvrWindowSeconds: 0,
    recordingEnabled: true,
    recordingVisibility: null,
    liveCaptions: false,
    liveCaptionsLanguage: "en",
    webrtcPlayback: false,
    externalId: null,
    passthrough: null,
    createdAt: new Date("2026-12-08T10:00:00Z"),
    updatedAt: new Date("2026-12-08T10:00:00Z"),
    viewers: null,
    sessionCount: 0,
    lastSession: null,
    ...overrides,
  };
}

/** A made-up key, built at runtime so secret scanners do not read it as one. */
const STREAM_KEY = `ls_V1StGXR8Z5jdHi6BmyT2a_${"Q7xWm2Lp".repeat(4)}`;

/** A live stream with its key, as create and reset return it. */
export function liveStreamWithKey(overrides: Partial<LiveStream> = {}, streamKey = STREAM_KEY): LiveStreamWithKey {
  const stream = liveStream(overrides);
  const credentials = `?pass=${streamKey}`;
  return {
    ...stream,
    streamKey,
    publish: {
      obsStreamKey: `${stream.id}${credentials}`,
      rtmpPublishUrl: `${stream.ingest.rtmpUrl}/${stream.id}${credentials}`,
      rtmpsPublishUrl: null,
      srtPublishUrl: `${stream.ingest.srtUrl}?streamid=publish:live/${stream.id}::${streamKey}`,
    },
  };
}

/** The server's status as `GET /v1/system/status` returns it: healthy and fully configured unless overridden. */
export function systemStatus(overrides: Partial<SystemStatus> = {}): SystemStatus {
  return {
    version: "1.4.0",
    revision: "abcdef1234567",
    maintenance: "off",
    checks: { postgres: "up", redis: "up", storage: "up" },
    queues: {
      "video-transcode": { waiting: 0, active: 1, delayed: 0, failed: 0, workers: 2 },
      email: { waiting: 0, active: 0, delayed: 0, failed: 0, workers: 1 },
    },
    services: {
      ai: { transcription: true, insights: true, embeddings: true, translation: true, autoTranslation: false },
      email: { provider: "smtp", delivering: true },
      live: { enabled: false },
      delivery: "presigned",
      webhooks: true,
      mcp: true,
      urlIngest: true,
    },
    issues: [],
    checkedAt: new Date("2026-12-11T10:00:00Z"),
    details: null,
    ...overrides,
  };
}
