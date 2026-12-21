import { MAX_USAGE_DAYS } from "@server/usage/report";
import { t } from "elysia";

export const ErrorResponse = t.Object({ error: t.String() });

const DAY_PATTERN = String.raw`^\d{4}-\d{2}-\d{2}$`;

const Day = t.String({ pattern: DAY_PATTERN, description: "A day, `YYYY-MM-DD` (UTC)." });

export const UsageQuery = t.Object({
  from: t.Optional(
    t.String({
      pattern: DAY_PATTERN,
      description: "The first day, `YYYY-MM-DD` (UTC). The first of the month by default.",
    }),
  ),
  to: t.Optional(
    t.String({
      pattern: DAY_PATTERN,
      description: `The last day, included. Today by default. At most ${String(MAX_USAGE_DAYS)} days after \`from\`.`,
    }),
  ),
});

export const OrgIdParam = t.Object({ id: t.String({ pattern: "^[A-Za-z0-9_-]{1,64}$" }) });

const Counts = {
  encodedSeconds: t.Integer({
    description: "Seconds of source video transcoded; a video transcoded again counts again.",
  }),
  deliveredSeconds: t.Integer({ description: "Seconds of video played, as the players reported it." }),
  views: t.Integer(),
};

export const UsageResponse = t.Object({
  from: Day,
  to: Day,
  storage: t.Object({
    bytes: t.Nullable(t.Integer({ description: "Bytes in object storage at the latest measurement." })),
    measuredOn: t.Nullable(t.String({ description: "The day of that measurement, `YYYY-MM-DD`." })),
  }),
  quotas: t.Object(
    {
      storageBytes: t.Nullable(t.Integer({ description: "The storage quota in bytes; null: none." })),
      encodedMinutesPerMonth: t.Nullable(
        t.Integer({ description: "Minutes of video the organization may transcode per calendar month; null: none." }),
      ),
      encodedSecondsThisMonth: t.Integer({
        description:
          "Seconds transcoded this calendar month (UTC), whatever the period: what the encoding quota counts.",
      }),
      liveHoursPerMonth: t.Nullable(
        t.Integer({ description: "Hours the organization may stream live per calendar month; null: none." }),
      ),
      liveSecondsThisMonth: t.Integer({
        description: "Seconds streamed live this calendar month (UTC), sessions still live included.",
      }),
    },
    {
      description:
        "Over the storage quota, uploads are refused with 413; over the encoding quota, queued videos wait for the next month; over the live quota, no new session starts.",
    },
  ),
  totals: t.Object({
    ...Counts,
    storageByteDays: t.Integer({
      description: "Each measured day's storage added up: divide by 1e9 for gigabyte-days.",
    }),
    peakStorageBytes: t.Nullable(t.Integer({ description: "The most storage measured in the period." })),
  }),
  daily: t.Array(
    t.Object({
      day: Day,
      storageBytes: t.Nullable(t.Integer({ description: "The day's last storage measurement; null when none ran." })),
      ...Counts,
    }),
  ),
});
