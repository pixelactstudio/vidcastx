import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import {
  MAX_WATERMARK_TEXT,
  MIN_WATERMARK_OPACITY,
  organizationWatermark,
  updateOrganizationWatermark,
} from "@server/watermark/service";
import { Elysia, t } from "elysia";

const ErrorResponse = t.Object({ error: t.String() });

// Not t.UnionEnum: it defaults to its first value, so a PATCH without a position would move the watermark.
const Position = t.Union([
  t.Literal("top-left"),
  t.Literal("top-right"),
  t.Literal("bottom-left"),
  t.Literal("bottom-right"),
  t.Literal("center"),
]);

const WatermarkResponse = t.Object({
  text: t.Nullable(t.String({ description: "Burned into every rendition. Null: no watermark." })),
  position: Position,
  opacity: t.Integer({ description: "Percent, 10 to 100." }),
});

const WatermarkBody = t.Partial(
  t.Object({
    text: t.Nullable(
      t.String({ maxLength: MAX_WATERMARK_TEXT, description: "One line. `null` or blank turns the watermark off." }),
    ),
    position: Position,
    opacity: t.Integer({ minimum: MIN_WATERMARK_OPACITY, maximum: 100 }),
  }),
);

/**
 * The organization's watermark (MKT-37): text FFmpeg burns into every
 * rendition of the videos transcoded after it is set. Owners and admins
 * (and API keys) change it; every member can read it.
 */
export const watermarkController = new Elysia({ prefix: "/organization/watermark", name: "watermark-controller" })
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function getOrganizationWatermark({ principal }) {
      return organizationWatermark(principal.orgId);
    },
    {
      detail: operation("Organization", "Get the organization's watermark", {
        description: "The text burned into new videos, where it sits and how opaque it is.",
      }),
      response: { 200: WatermarkResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )
  .patch(
    "/",
    async function updateWatermark({ principal, body, request }) {
      const updated = await updateOrganizationWatermark(principal.orgId, body);
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "organization.watermark_changed",
        targetType: "organization",
        targetId: principal.orgId,
        details: { enabled: updated.text !== null, position: updated.position, opacity: updated.opacity },
      });
      return updated;
    },
    {
      requireManager: true,
      detail: operation("Organization", "Change the organization's watermark", {
        description:
          "Send only what changes. It applies to videos transcoded from now on; videos already ready keep their renditions. A video can take its own text or none (`PUT /v1/videos/{id}/watermark`).",
      }),
      body: WatermarkBody,
      response: { 200: WatermarkResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );
