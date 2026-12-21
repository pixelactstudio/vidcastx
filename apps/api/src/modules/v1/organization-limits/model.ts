import { t } from "elysia";

const limitFields = {
  maxConcurrentTranscodes: t.Integer({
    minimum: 1,
    maximum: 1000,
    description: "Transcodes active at once. Instance default: `MAX_TRANSCODES_PER_ORG`.",
  }),
  maxLiveStreams: t.Integer({
    minimum: 1,
    maximum: 100_000,
    description: "Live streams the organization may have. Instance default: `LIVE_MAX_STREAMS_PER_ORG`.",
  }),
  liveDvrMaxSeconds: t.Integer({
    minimum: 0,
    maximum: 7 * 24 * 3600,
    description:
      "Longest DVR window a live stream may set, in seconds; 0 turns DVR off. Instance default: `LIVE_DVR_MAX_SECONDS`.",
  }),
  maxSimulcastTargets: t.Integer({
    minimum: 1,
    maximum: 100,
    description: "Simulcast targets one live stream may have. Instance default: `LIVE_MAX_SIMULCAST_TARGETS`.",
  }),
  maxUploadBytes: t.Integer({
    minimum: 1,
    description: "Largest upload, in bytes. Instance default: `UPLOAD_MAX_BYTES`.",
  }),
  maxStorageBytes: t.Integer({
    minimum: 0,
    description: "Storage quota in bytes; 0 for none. Instance default: `STORAGE_QUOTA_BYTES_PER_ORG`.",
  }),
  maxEncodedMinutesPerMonth: t.Integer({
    minimum: 0,
    maximum: 100_000_000,
    description:
      "Minutes of video transcoded per calendar month (UTC); 0 for none. Instance default: `ENCODING_QUOTA_MINUTES_PER_ORG`.",
  }),
  maxLiveHoursPerMonth: t.Integer({
    minimum: 0,
    maximum: 1_000_000,
    description:
      "Hours of live streaming per calendar month (UTC); 0 for none. Instance default: `LIVE_QUOTA_HOURS_PER_ORG`.",
  }),
};

const Limits = t.Object({
  maxConcurrentTranscodes: t.Integer(),
  maxLiveStreams: t.Integer(),
  liveDvrMaxSeconds: t.Integer(),
  maxSimulcastTargets: t.Integer(),
  maxUploadBytes: t.Integer(),
  maxStorageBytes: t.Integer(),
  maxEncodedMinutesPerMonth: t.Integer(),
  maxLiveHoursPerMonth: t.Integer(),
});

const Overrides = t.Object({
  maxConcurrentTranscodes: t.Nullable(t.Integer()),
  maxLiveStreams: t.Nullable(t.Integer()),
  liveDvrMaxSeconds: t.Nullable(t.Integer()),
  maxSimulcastTargets: t.Nullable(t.Integer()),
  maxUploadBytes: t.Nullable(t.Integer()),
  maxStorageBytes: t.Nullable(t.Integer()),
  maxEncodedMinutesPerMonth: t.Nullable(t.Integer()),
  maxLiveHoursPerMonth: t.Nullable(t.Integer()),
});

/** What `PATCH /v1/admin/organizations/:id/limits` takes: any subset; null returns a limit to the instance's. */
export const UpdateOrganizationLimitsBody = t.Partial(
  t.Object({
    maxConcurrentTranscodes: t.Nullable(limitFields.maxConcurrentTranscodes),
    maxLiveStreams: t.Nullable(limitFields.maxLiveStreams),
    liveDvrMaxSeconds: t.Nullable(limitFields.liveDvrMaxSeconds),
    maxSimulcastTargets: t.Nullable(limitFields.maxSimulcastTargets),
    maxUploadBytes: t.Nullable(limitFields.maxUploadBytes),
    maxStorageBytes: t.Nullable(limitFields.maxStorageBytes),
    maxEncodedMinutesPerMonth: t.Nullable(limitFields.maxEncodedMinutesPerMonth),
    maxLiveHoursPerMonth: t.Nullable(limitFields.maxLiveHoursPerMonth),
  }),
);

/** An organization's limits: what applies, its own overrides, and the instance's values. */
export const OrganizationLimitsResponse = t.Object({
  orgId: t.String(),
  effective: t.Composite([Limits], { description: "The limits that apply to this organization." }),
  overrides: t.Composite([Overrides], {
    description: "Values an instance administrator set for this organization; null uses the instance's.",
  }),
  instance: t.Composite([Limits], { description: "The install-wide values (env vars)." }),
});

export const OrgIdParam = t.Object({ id: t.String({ pattern: "^[A-Za-z0-9_-]{1,64}$" }) });

export const ErrorResponse = t.Object({ error: t.String() });
