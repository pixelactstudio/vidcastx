import { t } from "elysia";

const Seconds = t.Number({ minimum: 0, maximum: 1_000_000 });
const Range = t.Tuple([Seconds, Seconds], { description: "`[start, end]` in seconds" });

/** Ranges one report carries at most: the player reports every few seconds. */
const MAX_REPORTED_RANGES = 50;

export const ProgressReportBody = t.Object({
  position: t.Number({ minimum: 0, maximum: 1_000_000, description: "Where the viewer is now, in seconds" }),
  ranges: t.Array(Range, {
    maxItems: MAX_REPORTED_RANGES,
    description: "What the viewer played since the last report; overlapping ranges are fine",
  }),
});

export const ProgressResponse = t.Object({
  viewerId: t.String(),
  position: t.Number({ description: "Where the viewer last was, in seconds: where playback resumes" }),
  watchedSeconds: t.Number({ description: "Seconds watched at least once" }),
  watchedRanges: t.Array(Range, { description: "Watched ranges, sorted and merged" }),
  percentWatched: t.Nullable(
    t.Number({ description: "Share of the video watched, 0 to 100; null without a duration" }),
  ),
  completedAt: t.Nullable(t.Date({ description: "When the viewer first watched 90% of the video" })),
  updatedAt: t.Date(),
});

export const PlaybackProgressResponse = t.Object({
  progress: t.Nullable(ProgressResponse, { description: "Null until the viewer reports progress" }),
});

export const ViewerListQuery = t.Object({
  before: t.Optional(
    t.Date({ description: "Viewers active before this time: pass the last `updatedAt` for the next page" }),
  ),
});

export const ViewerListResponse = t.Object({
  viewers: t.Number({ description: "Viewers who reported progress" }),
  completed: t.Number({ description: "Of them, those who watched 90% of the video" }),
  items: t.Array(ProgressResponse, { description: "Most recently active first, at most 100" }),
});
