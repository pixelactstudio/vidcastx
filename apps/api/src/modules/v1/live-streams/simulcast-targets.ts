import { accessControl } from "@server/auth";
import { presentSimulcastTarget } from "@server/live/presenter";
import { liveSettings } from "@server/live/settings";
import { SimulcastService } from "@server/live/simulcast";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { ErrorResponse } from "./model";
import { LiveStreamService } from "./service";
import {
  CreateSimulcastTargetBody,
  DeleteSimulcastTargetResponse,
  SimulcastTargetListResponse,
  SimulcastTargetParam,
  SimulcastTargetResponse,
  SimulcastTargetsParam,
  UpdateSimulcastTargetBody,
} from "./simulcast-model";

const STREAM_NOT_FOUND = { error: "Live stream not found" };
const TARGET_NOT_FOUND = { error: "Simulcast target not found" };

/** The caller's target of the caller's stream, or which of the two is missing. */
async function findTarget(liveStreamId: string, targetId: string, orgId: string) {
  const stream = await LiveStreamService.get(liveStreamId, orgId);
  if (!stream) return { ok: false as const, error: STREAM_NOT_FOUND };
  const target = await SimulcastService.get(stream.id, targetId);
  if (!target) return { ok: false as const, error: TARGET_NOT_FOUND };
  return { ok: true as const, target };
}

/**
 * A live stream's simulcast targets (`/live-streams/:id/simulcast-targets`):
 * other platforms the live worker forwards the stream to while it is live.
 * Reading needs any role; changing them (they hold stream keys) an owner or
 * admin role, which API keys have.
 */
export const simulcastTargetController = new Elysia({
  prefix: "/:id/simulcast-targets",
  name: "simulcast-target-controller",
})
  // Live streaming is off unless LIVE_ENABLED is set: every route then answers 404, before any auth check.
  .onBeforeHandle(function requireLiveEnabled({ status }) {
    return liveSettings.enabled ? undefined : status(404, { error: "Not found" });
  })
  .use(accessControl)
  .guard({ principal: true, requireFullLibrary: true })

  .get(
    "/",
    async function listSimulcastTargets({ params, principal, status }) {
      const stream = await LiveStreamService.get(params.id, principal.orgId);
      if (!stream) return status(404, STREAM_NOT_FOUND);
      const targets = await SimulcastService.list(stream.id);
      return { simulcastTargets: targets.map((target) => presentSimulcastTarget(target)) };
    },
    {
      detail: operation("Live Streams", "List a live stream's simulcast targets", {
        description:
          "The platforms the stream is forwarded to while it is live, oldest first, with each one's forwarding `status`. Stream keys are shown masked.",
      }),
      params: SimulcastTargetsParam,
      response: { 200: SimulcastTargetListResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/",
    async function createSimulcastTarget({ params, principal, body, status }) {
      const stream = await LiveStreamService.get(params.id, principal.orgId);
      if (!stream) return status(404, STREAM_NOT_FOUND);
      const result = await SimulcastService.create(stream, body);
      if (!result.ok) return status(result.code, { error: result.error });
      return result.target;
    },
    {
      detail: operation("Live Streams", "Add a simulcast target", {
        description:
          "Forward the stream, as the encoder sends it (no re-encoding), to another platform's RTMP or RTMPS server while it is live. A stream that is live starts forwarding within seconds. The key is stored encrypted and never returned. Sends `simulcast_target.created`. 409 when the stream already has the maximum number of targets (5); 503 when the server has no `SIMULCAST_ENCRYPTION_KEY`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      params: SimulcastTargetsParam,
      body: CreateSimulcastTargetBody,
      response: {
        200: SimulcastTargetResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        503: ErrorResponse,
      },
    },
  )

  .get(
    "/:targetId",
    async function getSimulcastTarget({ params, principal, status }) {
      const found = await findTarget(params.id, params.targetId, principal.orgId);
      if (!found.ok) return status(404, found.error);
      return presentSimulcastTarget(found.target);
    },
    {
      detail: operation("Live Streams", "Get a simulcast target", {
        description: "The target's server, masked key, `status` and, after a failure, `lastError`.",
      }),
      params: SimulcastTargetParam,
      response: { 200: SimulcastTargetResponse, 404: ErrorResponse },
    },
  )

  .patch(
    "/:targetId",
    async function updateSimulcastTarget({ params, principal, body, status }) {
      const found = await findTarget(params.id, params.targetId, principal.orgId);
      if (!found.ok) return status(404, found.error);
      const result = await SimulcastService.update(found.target, body);
      if (!result.ok) return status(result.code, { error: result.error });
      return result.target;
    },
    {
      detail: operation("Live Streams", "Update a simulcast target", {
        description:
          "Change the name, server, key or `enabled`. A live stream applies the change within seconds: disabling stops forwarding, a new server or key reconnects. Saving a `failed` target, even unchanged, clears the failure and reconnects it. Sends `simulcast_target.updated`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      params: SimulcastTargetParam,
      body: UpdateSimulcastTargetBody,
      response: {
        200: SimulcastTargetResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        503: ErrorResponse,
      },
    },
  )

  .post(
    "/:targetId/reconnect",
    async function reconnectSimulcastTarget({ params, principal, status }) {
      const found = await findTarget(params.id, params.targetId, principal.orgId);
      if (!found.ok) return status(404, found.error);
      return SimulcastService.reconnect(found.target);
    },
    {
      detail: operation("Live Streams", "Reconnect a simulcast target", {
        description:
          "Forward to the target again now, with the same server and key: a `failed` target gets a fresh set of retries, and a live one is restarted. A live stream reconnects within seconds. Sends `simulcast_target.idle` when the status changes. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      params: SimulcastTargetParam,
      response: { 200: SimulcastTargetResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/:targetId",
    async function deleteSimulcastTarget({ params, principal, status }) {
      const found = await findTarget(params.id, params.targetId, principal.orgId);
      if (!found.ok) return status(404, found.error);
      await SimulcastService.delete(found.target);
      return { status: "deleted" as const, id: found.target.id };
    },
    {
      detail: operation("Live Streams", "Delete a simulcast target", {
        description:
          "Removes the target; a live stream stops forwarding to it within seconds. Sends `simulcast_target.deleted`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      params: SimulcastTargetParam,
      response: { 200: DeleteSimulcastTargetResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
