import type { AuditDetail } from "@vidcastx/auth/audit";
import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { DISCOVERY_MAX_VIDEOS, discoverVideos } from "@server/exports/discovery";
import { presentExport, requestOrganizationExport } from "@server/exports/service";
import { CodedErrorResponse as ErrorResponse } from "@server/lib/refusal";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import type { HoldNote } from "./service";
import { ExportResponse } from "../exports/model";
import { listFacts } from "../videos/list-facts";
import {
  heldVideos,
  MAX_HOLD_VIDEOS,
  MAX_VIDEO_RETENTION_DAYS,
  retentionSettings,
  setVideoHolds,
  updateRetention,
} from "./service";

const errors = { 401: ErrorResponse, 403: ErrorResponse };
/** Routes that read a body or query: a value out of range is a 400. */
const inputErrors = { 400: ErrorResponse, ...errors };

const RetentionResponse = t.Object({
  videoRetentionDays: t.Nullable(
    t.Integer({ description: "Videos older than this many days move to the trash. Null: kept until deleted." }),
  ),
  legalHold: t.Boolean({ description: "Nothing of the organization is deleted for good while on." }),
  legalHoldSince: t.Nullable(t.Date()),
});

const RetentionBody = t.Partial(
  t.Object({
    videoRetentionDays: t.Nullable(t.Integer({ minimum: 1, maximum: MAX_VIDEO_RETENTION_DAYS })),
    legalHold: t.Boolean({ description: "Owners and admins may put it on; only an owner may lift it." }),
  }),
);

const HeldVideo = t.Object({
  id: t.String(),
  title: t.String(),
  status: t.String(),
  deletedAt: t.Nullable(t.Date()),
  legalHoldSince: t.Nullable(t.Date()),
  heldBy: t.Nullable(t.String({ description: "Name of the person who placed the hold; null for an API key." })),
  reason: t.Nullable(t.String({ description: "Why the hold was placed, as typed then." })),
  thumbnailUrl: t.Nullable(t.String()),
});

const Reason = t.String({ minLength: 1, maxLength: 500, description: "Why, such as a case number." });

const VideoIdsBody = t.Object({ videoIds: t.Array(t.String(), { minItems: 1, maxItems: MAX_HOLD_VIDEOS }) });
const PlaceHoldsBody = t.Object({
  videoIds: t.Array(t.String(), { minItems: 1, maxItems: MAX_HOLD_VIDEOS }),
  reason: t.Optional(Reason),
});
const ChangedResponse = t.Object({ changed: t.Integer({ description: "Videos whose hold changed." }) });

const Query = t.String({ minLength: 1, maxLength: 200, description: "Words as in a web search, or part of a title." });

const DiscoveryMatch = t.Object({
  id: t.String(),
  title: t.String(),
  status: t.String(),
  createdAt: t.Date(),
  deletedAt: t.Nullable(t.Date({ description: "Trashed videos are searched too." })),
  inMetadata: t.Boolean({ description: "The title or description matched." }),
  inTranscript: t.Boolean({ description: "A transcript matched." }),
  held: t.Boolean({ description: "The video has a legal hold of its own." }),
  thumbnailUrl: t.Nullable(t.String()),
});

/** One audit event for a change to the holds of many videos. */
function holdChange(orgId: string, action: string, changed: number, details: Record<string, AuditDetail> = {}) {
  return { orgId, action, targetType: "organization", targetId: orgId, details: { videos: changed, ...details } };
}

function holdNote(userId: string | null, reason: string | undefined): HoldNote {
  return { by: userId, reason: reason?.trim() || null };
}

function reasonDetail(reason: string | null): Record<string, AuditDetail> {
  return reason === null ? {} : { reason };
}

/** Matches shown by a search; an export or a hold covers up to `DISCOVERY_MAX_VIDEOS`. */
const DISCOVERY_PAGE = 200;

/**
 * Retention and legal holds (MKT-18): a policy that moves old videos to the
 * trash, a hold on the whole organization or on single videos that stops
 * every permanent deletion, and discovery: finding every video whose title,
 * description or transcript mentions something, trash included, to hold or
 * export them. Owners and admins (and API keys); lifting a hold needs an owner.
 */
export const retentionController = new Elysia({ prefix: "/organization", name: "retention-controller" })
  .use(accessControl)
  // Retention, holds and discovery reach every video: not for someone limited to some folders.
  .guard({ principal: true, requireFullLibrary: true })
  .get(
    "/retention",
    async function getRetention({ principal }) {
      return retentionSettings(principal.orgId);
    },
    {
      requireManager: true,
      detail: operation("Organization", "Get the retention policy and legal hold", {
        description:
          "How long videos are kept before they move to the trash, and whether the organization is under a legal hold. The trash's own retention is in the organization's settings.",
      }),
      response: { 200: RetentionResponse, ...errors },
    },
  )
  .patch(
    "/retention",
    async function updateRetentionPolicy({ principal, body, request, status }) {
      const result = await updateRetention(principal.orgId, body, principal.role === "owner");
      if (!result.ok) return status(result.code, { error: result.error });
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "organization.retention_changed",
        targetType: "organization",
        targetId: principal.orgId,
        details: {
          ...(body.videoRetentionDays === undefined ? {} : { videoRetentionDays: body.videoRetentionDays }),
          ...(body.legalHold === undefined ? {} : { legalHold: body.legalHold }),
        },
      });
      return result.settings;
    },
    {
      requireManager: true,
      detail: operation("Organization", "Change the retention policy or legal hold", {
        description:
          "`videoRetentionDays` moves videos older than that to the trash, hourly; `null` keeps them. `legalHold: true` stops every permanent deletion in the organization (trash purge, retention, **Delete permanently**, deleting the organization) until an owner sets it to `false`. An admin or API key lifting it gets 403.",
      }),
      body: RetentionBody,
      response: { 200: RetentionResponse, ...inputErrors },
    },
  )
  .get(
    "/legal-holds",
    async function listLegalHolds({ principal }) {
      return { data: await heldVideos(principal.orgId) };
    },
    {
      requireManager: true,
      detail: operation("Organization", "List the videos under a legal hold", {
        description:
          "Videos with a hold of their own, oldest hold first. An organization-wide hold is in `/retention`.",
      }),
      response: { 200: t.Object({ data: t.Array(HeldVideo) }), ...errors },
    },
  )
  .post(
    "/legal-holds",
    async function placeLegalHolds({ principal, body, request }) {
      const note = holdNote(principal.userId, body.reason);
      const changed = await setVideoHolds(principal.orgId, body.videoIds, note);
      await recordAudit(
        principal,
        request,
        holdChange(principal.orgId, "video.legal_hold_placed", changed, reasonDetail(note.reason)),
      );
      return { changed };
    },
    {
      requireManager: true,
      detail: operation("Organization", "Put videos under a legal hold", {
        description:
          "A held video stays in the trash and cannot be deleted for good until an owner lifts the hold. Ids of other organizations' videos are ignored.",
      }),
      body: PlaceHoldsBody,
      response: { 200: ChangedResponse, ...inputErrors },
    },
  )
  .post(
    "/legal-holds/release",
    async function releaseLegalHolds({ principal, body, request, status }) {
      if (principal.role !== "owner") return status(403, { error: "Only an owner can lift a legal hold" });
      const changed = await setVideoHolds(principal.orgId, body.videoIds, null);
      await recordAudit(principal, request, holdChange(principal.orgId, "video.legal_hold_lifted", changed));
      return { changed };
    },
    {
      requireManager: true,
      detail: operation("Organization", "Lift the legal hold from videos", {
        description: "Needs an owner. The videos follow the trash and retention rules again.",
      }),
      body: VideoIdsBody,
      response: { 200: ChangedResponse, ...inputErrors },
    },
  )
  .get(
    "/discovery",
    async function searchForDiscovery({ principal, query }) {
      const matches = await discoverVideos(principal.orgId, query.q, DISCOVERY_PAGE + 1);
      const shown = matches.slice(0, DISCOVERY_PAGE);
      const facts = await listFacts(shown.map((match) => match.id));
      return {
        data: shown.map((match) => ({ ...match, thumbnailUrl: facts.get(match.id)?.thumbnailUrl ?? null })),
        more: matches.length > DISCOVERY_PAGE,
      };
    },
    {
      requireManager: true,
      detail: operation("Organization", "Search every video for discovery", {
        description: `Every video whose title, description or transcript matches \`q\`, trashed ones included, newest first. Shows up to ${String(DISCOVERY_PAGE)}; \`more\` says there are others. Holds and exports by query cover up to ${String(DISCOVERY_MAX_VIDEOS)}.`,
      }),
      query: t.Object({ q: Query }),
      response: {
        200: t.Object({ data: t.Array(DiscoveryMatch), more: t.Boolean() }),
        ...inputErrors,
      },
    },
  )
  .post(
    "/discovery/holds",
    async function holdDiscoveryMatches({ principal, body, request }) {
      const matches = await discoverVideos(principal.orgId, body.query);
      const note = holdNote(principal.userId, body.reason);
      const changed = await setVideoHolds(
        principal.orgId,
        matches.map((match) => match.id),
        note,
      );
      await recordAudit(
        principal,
        request,
        holdChange(principal.orgId, "video.legal_hold_placed", changed, {
          query: body.query,
          ...reasonDetail(note.reason),
        }),
      );
      return { changed };
    },
    {
      requireManager: true,
      detail: operation("Organization", "Put every match of a search under a legal hold", {
        description: "Holds every video `GET /discovery` would match for `query`.",
      }),
      body: t.Object({ query: Query, reason: t.Optional(Reason) }),
      response: { 200: ChangedResponse, ...inputErrors },
    },
  )
  .post(
    "/discovery/exports",
    async function exportDiscoveryMatches({ principal, body, request, status }) {
      const result = await requestOrganizationExport(principal.orgId, principal.userId, body.query);
      if (!result.ok) return status(409, { error: result.error });
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "organization.export_requested",
        targetType: "organization",
        targetId: principal.orgId,
        details: { exportId: result.export.id, query: body.query },
      });
      return status(202, presentExport(result.export));
    },
    {
      requireManager: true,
      detail: operation("Organization", "Export every match of a search", {
        description:
          "Queues a JSON export of the videos the search matches, with their transcripts, captions, chapters, summaries and links to the original files. It lists with the organization's exports.",
      }),
      body: t.Object({ query: Query }),
      response: { 202: ExportResponse, 409: ErrorResponse, ...inputErrors },
    },
  );
