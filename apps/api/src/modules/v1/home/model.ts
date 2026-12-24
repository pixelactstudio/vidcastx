import { t } from "elysia";

import { ABUSE_REASONS } from "@vidcastx/database/schema/abuse-report-schema";
import { videoStatusEnum } from "@vidcastx/database/schema/video-schema";

import { failureCodeSchema } from "../videos/model";

const Count = t.Integer({ minimum: 0, description: "How many there are; `items` holds the first 5" });

const VideoItem = { id: t.String(), title: t.String(), thumbnailUrl: t.Nullable(t.String()) };

export const HomeResponse = t.Object({
  attention: t.Nullable(
    t.Object({
      total: t.Integer({ minimum: 0, description: "The counts below added up" }),
      failedVideos: t.Object(
        {
          count: Count,
          items: t.Array(
            t.Object({
              ...VideoItem,
              failureReason: t.Nullable(t.String()),
              failureCode: failureCodeSchema(),
              folder: t.Nullable(t.Object({ id: t.String(), name: t.String() })),
              createdAt: t.Date(),
            }),
          ),
        },
        { description: "Videos whose processing failed, newest first" },
      ),
      unreadCaptions: t.Object(
        { count: Count, items: t.Array(t.Object({ ...VideoItem, createdAt: t.Date() })) },
        { description: "Ready videos whose captions no person has checked, newest first" },
      ),
      pendingReviews: t.Nullable(
        t.Object(
          {
            count: Count,
            oldestRequestedAt: t.Nullable(t.Date()),
            items: t.Array(
              t.Object({ ...VideoItem, requestedAt: t.Nullable(t.Date()), requestedBy: t.Nullable(t.String()) }),
            ),
          },
          { description: "Videos waiting for a review, longest waiting first. Owners and admins only" },
        ),
      ),
      openReports: t.Nullable(
        t.Object(
          {
            count: Count,
            items: t.Array(
              t.Object({
                id: t.String(),
                reason: t.UnionEnum(ABUSE_REASONS),
                createdAt: t.Date(),
                video: t.Object({ id: t.String(), title: t.String() }),
              }),
            ),
          },
          { description: "Open abuse reports, newest first. Owners and admins only" },
        ),
      ),
    }),
    {
      description: "What waits for you: a member sees their own videos only. Null for a viewer, who can change nothing",
    },
  ),
  inProgress: t.Object(
    {
      count: Count,
      items: t.Array(
        t.Object({
          ...VideoItem,
          status: t.UnionEnum(videoStatusEnum.enumValues),
          progress: t.Nullable(t.Integer({ description: "Percent of the running transcode while `processing`" })),
          queuePosition: t.Nullable(
            t.Integer({ minimum: 1, description: "Place in the organization's queue: 1 is next in line" }),
          ),
          createdAt: t.Date(),
        }),
      ),
    },
    { description: "Videos being processed, then the ones waiting, in the order they will be processed" },
  ),
  liveNow: t.Nullable(
    t.Object({
      count: Count,
      items: t.Array(
        t.Object({
          id: t.String(),
          name: t.String(),
          playbackId: t.String(),
          status: t.String({ description: "`active`, `disconnected` or `connected`" }),
          startedAt: t.Nullable(t.Date()),
          viewers: t.Nullable(t.Integer({ minimum: 0 })),
        }),
      ),
    }),
    {
      description:
        "Live streams with an encoder. Null when live streaming is off, you are limited to some folders, or the API key lacks `live:read`",
    },
  ),
});

export const ErrorResponse = t.Object({ error: t.String() });
