import { z } from "zod";

/** The LTI 1.3 and Deep Linking 2.0 claim names (MKT-26). */
export const CLAIM = {
  messageType: "https://purl.imsglobal.org/spec/lti/claim/message_type",
  version: "https://purl.imsglobal.org/spec/lti/claim/version",
  deploymentId: "https://purl.imsglobal.org/spec/lti/claim/deployment_id",
  targetLinkUri: "https://purl.imsglobal.org/spec/lti/claim/target_link_uri",
  custom: "https://purl.imsglobal.org/spec/lti/claim/custom",
  deepLinkingSettings: "https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings",
  deepLinkingData: "https://purl.imsglobal.org/spec/lti-dl/claim/data",
  contentItems: "https://purl.imsglobal.org/spec/lti-dl/claim/content_items",
} as const;

/** The custom parameter a resource link names its video by. */
export const PLAYBACK_ID_PARAM = "playback_id";

/** What a launch's ID token must hold, besides the signature, issuer and audience jose checks. */
export const LaunchClaims = z.object({
  nonce: z.string().min(1),
  azp: z.string().optional(),
  aud: z.union([z.string(), z.array(z.string())]),
  [CLAIM.messageType]: z.enum(["LtiResourceLinkRequest", "LtiDeepLinkingRequest"]),
  [CLAIM.version]: z.literal("1.3.0"),
  [CLAIM.deploymentId]: z.string().min(1),
  [CLAIM.targetLinkUri]: z.string().optional(),
  [CLAIM.custom]: z.record(z.string(), z.unknown()).optional(),
  [CLAIM.deepLinkingSettings]: z
    .object({
      deep_link_return_url: z.url(),
      accept_types: z.array(z.string()),
      data: z.string().optional(),
    })
    .optional(),
});
export type LaunchClaims = z.infer<typeof LaunchClaims>;

/** The playback ID a resource link launches: its `playback_id` custom parameter, else the target link's. */
export function launchedPlaybackId(claims: LaunchClaims): string | null {
  const custom = claims[CLAIM.custom]?.[PLAYBACK_ID_PARAM];
  if (typeof custom === "string" && custom.length > 0) return custom;
  const target = claims[CLAIM.targetLinkUri];
  if (target === undefined || !URL.canParse(target)) return null;
  return new URL(target).searchParams.get(PLAYBACK_ID_PARAM);
}

/** Whether the audience names the client, and an audience of several names it as the authorized party. */
export function audienceFits(claims: LaunchClaims, clientId: string): boolean {
  if (typeof claims.aud === "string") return claims.aud === clientId;
  if (!claims.aud.includes(clientId)) return false;
  return claims.aud.length === 1 || claims.azp === clientId;
}
