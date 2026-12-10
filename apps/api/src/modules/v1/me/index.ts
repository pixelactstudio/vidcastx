import { sessionAccess } from "@server/auth/session";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { ErrorResponse, MeResponse, SetActiveOrganizationBody } from "./model";
import { MeService } from "./service";

/**
 * The signed-in person, whether or not an organization is active: the web
 * app reads its role (with viewer, inherited and folder-limited roles),
 * two-factor and instance-admin standing here.
 */
export const meController = new Elysia({ prefix: "/me", name: "me-controller" })
  .use(sessionAccess)
  .guard({ signedIn: true })

  .get(
    "/",
    async function getMe({ signedIn }) {
      return MeService.describe(signedIn);
    },
    {
      detail: operation("Organization", "Get the signed-in person", {
        auth: "session",
        description:
          "The person, the active organization and their role in it (`blocked` says why it cannot be used), and every organization they can open.",
      }),
      response: { 200: MeResponse, 401: ErrorResponse },
    },
  )

  .put(
    "/active-organization",
    async function setActiveOrganization({ body, signedIn, status }) {
      const result = await MeService.setActive(signedIn, body.organizationId);
      if (!result.ok) return status(403, { error: result.error });
      return MeService.describe({ ...signedIn, activeOrganizationId: body.organizationId });
    },
    {
      detail: operation("Organization", "Switch the active organization", {
        auth: "session",
        description: "Also opens a sub-organization of one you own or run.",
      }),
      body: SetActiveOrganizationBody,
      response: { 200: MeResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );
