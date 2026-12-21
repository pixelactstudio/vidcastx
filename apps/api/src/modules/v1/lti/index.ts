import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { createPlatform, deletePlatform, listPlatforms, ltiToolUrls, presentPlatform } from "@server/lti/service";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

const ErrorResponse = t.Object({ error: t.String() });

const Platform = t.Object({
  id: t.String(),
  name: t.String(),
  issuer: t.String({ description: "The platform's issuer (`iss`)." }),
  clientId: t.String({ description: "The client ID the platform gave the tool." }),
  deploymentId: t.Nullable(t.String({ description: "The one deployment allowed; null allows every one." })),
  authLoginUrl: t.String({ description: "The platform's OIDC authentication request URL." }),
  jwksUrl: t.String({ description: "The platform's public keys." }),
  createdAt: t.Date(),
  lastLaunchAt: t.Nullable(t.Date({ description: "The last verified launch, to a few minutes; null: none yet." })),
});

const ToolUrls = t.Object(
  {
    loginUrl: t.String({ description: "OIDC login initiation URL." }),
    launchUrl: t.String({ description: "Target link URI and redirect URI." }),
    deepLinkingUrl: t.String({ description: "Deep Linking request URL." }),
    jwksUrl: t.String({ description: "The tool's public keys (public JWK set URL)." }),
  },
  { description: "What to enter in the platform's developer key or tool registration." },
);

const PlatformList = t.Object({ tool: ToolUrls, data: t.Array(Platform) });

const NewPlatform = t.Object({
  name: t.String({ minLength: 1, maxLength: 100 }),
  issuer: t.String({ minLength: 1, maxLength: 500 }),
  clientId: t.String({ minLength: 1, maxLength: 255 }),
  deploymentId: t.Optional(t.Nullable(t.String({ maxLength: 255 }))),
  authLoginUrl: t.String({ minLength: 1, maxLength: 2000 }),
  jwksUrl: t.String({ minLength: 1, maxLength: 2000 }),
});

/**
 * The learning platforms (LMS) the organization uses Vidcastx from, as an
 * LTI 1.3 tool (MKT-26). Owners and admins (and API keys) manage them.
 */
export const ltiPlatformController = new Elysia({ prefix: "/organization/lti", name: "lti-platform-controller" })
  .use(accessControl)
  .guard({ principal: true, requireManager: true })
  .get(
    "/platforms",
    async function listLtiPlatforms({ principal }) {
      const rows = await listPlatforms(principal.orgId);
      return { tool: ltiToolUrls(), data: rows.map((row) => presentPlatform(row)) };
    },
    {
      detail: operation("Organization", "List the learning platforms", {
        description: "The LTI 1.3 platforms registered, newest first, and the tool's URLs to enter in each.",
      }),
      response: { 200: PlatformList, 401: ErrorResponse, 403: ErrorResponse },
    },
  )
  .post(
    "/platforms",
    async function registerLtiPlatform({ principal, body, request, status }) {
      const created = await createPlatform(principal.orgId, body);
      if (!created.ok) return status(created.code, { error: created.error });
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "lti_platform.created",
        targetType: "lti_platform",
        targetId: created.platform.id,
        details: { name: created.platform.name, issuer: created.platform.issuer },
      });
      return status(201, presentPlatform(created.platform));
    },
    {
      detail: operation("Organization", "Register a learning platform", {
        description:
          "Takes the values from the platform's developer key or tool registration. The tool gets a key pair of its own for this platform, published at the tool's JWKS URL. An issuer and client ID can be registered once on the server.",
      }),
      body: NewPlatform,
      response: { 201: Platform, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 409: ErrorResponse },
    },
  )
  .delete(
    "/platforms/:platformId",
    async function removeLtiPlatform({ principal, params, request, status }) {
      if (!(await deletePlatform(principal.orgId, params.platformId))) {
        return status(404, { error: "Platform not found" });
      }
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "lti_platform.deleted",
        targetType: "lti_platform",
        targetId: params.platformId,
      });
      return { status: "deleted" as const, id: params.platformId };
    },
    {
      detail: operation("Organization", "Remove a learning platform", {
        description: "Its course links stop opening at once.",
      }),
      params: t.Object({ platformId: t.String({ pattern: "^[A-Za-z0-9_-]{1,64}$" }) }),
      response: {
        200: t.Object({ status: t.Literal("deleted"), id: t.String() }),
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
      },
    },
  );
