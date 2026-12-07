import type { Treaty } from "@elysiajs/eden";

import type { api } from "#app/lib/api";

type VideoItem = ReturnType<typeof api.api.v1.videos>;

/** A video as `GET /v1/videos/:id` returns it. */
export type VideoDetail = Treaty.Data<VideoItem["get"]>;
/** Status of an AI run and what it produced. */
export type VideoInsights = Treaty.Data<VideoItem["insights"]["get"]>;
export type VideoTranscript = Treaty.Data<VideoItem["transcript"]["get"]>;
/** One page of `GET /v1/videos`. */
export type VideoPage = Treaty.Data<typeof api.api.v1.videos.get>;
