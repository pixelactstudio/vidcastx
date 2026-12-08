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
    failureReason: null,
    thumbnailUrl: "https://cdn.example.test/weekly.jpg",
    previewUrl: null,
    playbackUrl: null,
    ...overrides,
  };
}
