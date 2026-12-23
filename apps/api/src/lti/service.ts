import { randomBytes } from "node:crypto";
import { likePattern } from "@server/ai/search";
import { env } from "@server/env";
import { appUrl } from "@server/modules/mcp/watch-link";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { stillUrl } from "@server/modules/v1/videos/presenter";
import { webhookSettings } from "@server/webhooks/settings";
import { checkWebhookUrl } from "@server/webhooks/url-guard";
import { errors as joseErrors, jwtVerify, SignJWT } from "jose";
import { z } from "zod";

import { and, desc, eq, ilike, isNull, lt, or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { ltiPlatforms } from "@vidcastx/database/schema/lti-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { redis } from "@vidcastx/redis";

import type { LaunchClaims as Claims } from "./claims";
import type { PickableVideo } from "./html";
import { audienceFits, CLAIM, LaunchClaims, launchedPlaybackId, PLAYBACK_ID_PARAM } from "./claims";
import { PlatformKeysError, platformKeys } from "./platform-keys";
import { newToolKeys, storedJwk, TOOL_ALGORITHM, toolSigningKey } from "./tool-keys";

export type LtiPlatformRow = typeof ltiPlatforms.$inferSelect;

/** A login's state and nonce wait this long for the platform's launch. */
const LOGIN_SECONDS = 600;
/** A Deep Linking picker stays open this long. */
const PICKER_SECONDS = 1800;
/** How long a launched private video plays without a new launch. */
export const LTI_PLAYBACK_TOKEN_SECONDS = 6 * 3600;
const PICKER_SIZE = 100;

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

/** The addresses a platform is configured with (MKT-26). */
export function ltiToolUrls() {
  const base = `${env.API_PUBLIC_URL}/api/lti`;
  return {
    loginUrl: `${base}/login`,
    launchUrl: `${base}/launch`,
    deepLinkingUrl: `${base}/launch`,
    jwksUrl: `${base}/jwks`,
  };
}

/** What the API shows of a platform: never the tool's private key. */
export function presentPlatform(row: LtiPlatformRow) {
  return {
    id: row.id,
    name: row.name,
    issuer: row.issuer,
    clientId: row.clientId,
    deploymentId: row.deploymentId,
    authLoginUrl: row.authLoginUrl,
    jwksUrl: row.jwksUrl,
    createdAt: row.createdAt,
    lastLaunchAt: row.lastLaunchAt,
  };
}

export async function listPlatforms(orgId: string): Promise<LtiPlatformRow[]> {
  return db.select().from(ltiPlatforms).where(eq(ltiPlatforms.orgId, orgId)).orderBy(desc(ltiPlatforms.createdAt));
}

export interface NewPlatform {
  name: string;
  issuer: string;
  clientId: string;
  deploymentId?: string | null | undefined;
  authLoginUrl: string;
  jwksUrl: string;
}

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function isWebUrl(raw: string): boolean {
  if (!URL.canParse(raw)) return false;
  const { protocol } = new URL(raw);
  return protocol === "https:" || protocol === "http:";
}

/** Registers a platform with a key pair of its own. 409 when the issuer and client ID are taken. */
export async function createPlatform(
  orgId: string,
  input: NewPlatform,
): Promise<{ ok: true; platform: LtiPlatformRow } | { ok: false; code: 400 | 409; error: string }> {
  if (!isWebUrl(input.authLoginUrl)) return { ok: false, code: 400, error: "authLoginUrl must be an http(s) URL" };
  const jwks = await checkWebhookUrl(input.jwksUrl, { allowPrivate: webhookSettings.allowPrivateUrls });
  if (!jwks.ok) return { ok: false, code: 400, error: `jwksUrl: ${jwks.error}` };
  const [taken] = await db
    .select({ id: ltiPlatforms.id })
    .from(ltiPlatforms)
    .where(and(eq(ltiPlatforms.issuer, input.issuer), eq(ltiPlatforms.clientId, input.clientId)))
    .limit(1);
  if (taken) return { ok: false, code: 409, error: "This issuer and client ID are already registered" };

  const id = generateId("ltp");
  const keys = await newToolKeys(id);
  const [platform] = await db
    .insert(ltiPlatforms)
    .values({
      id,
      orgId,
      name: input.name.trim(),
      issuer: input.issuer.trim(),
      clientId: input.clientId.trim(),
      deploymentId: blankToNull(input.deploymentId),
      authLoginUrl: input.authLoginUrl,
      jwksUrl: input.jwksUrl,
      toolPublicKey: keys.publicKey,
      toolPrivateKey: keys.privateKey,
    })
    .onConflictDoNothing()
    .returning();
  if (!platform) return { ok: false, code: 409, error: "This issuer and client ID are already registered" };
  return { ok: true, platform };
}

/** Removes a platform; its launches stop at once. */
export async function deletePlatform(orgId: string, platformId: string): Promise<boolean> {
  const removed = await db
    .delete(ltiPlatforms)
    .where(and(eq(ltiPlatforms.orgId, orgId), eq(ltiPlatforms.id, platformId)))
    .returning({ id: ltiPlatforms.id });
  return removed.length > 0;
}

/** Every platform's public tool key, which platforms check the tool's messages with. */
export async function toolJwks() {
  const rows = await db.select({ key: ltiPlatforms.toolPublicKey }).from(ltiPlatforms);
  return { keys: rows.map((row) => storedJwk(row.key)) };
}

async function platformById(id: string): Promise<LtiPlatformRow | undefined> {
  const [row] = await db.select().from(ltiPlatforms).where(eq(ltiPlatforms.id, id)).limit(1);
  return row;
}

async function platformFor(
  issuer: string,
  clientId: string | undefined,
): Promise<Result<{ platform: LtiPlatformRow }>> {
  const where = clientId
    ? and(eq(ltiPlatforms.issuer, issuer), eq(ltiPlatforms.clientId, clientId))
    : eq(ltiPlatforms.issuer, issuer);
  const rows = await db.select().from(ltiPlatforms).where(where).limit(2);
  const [platform] = rows;
  if (!platform) return { ok: false, error: "This learning platform is not registered with Vidcastx" };
  if (rows.length > 1) return { ok: false, error: "The platform must send client_id: several are registered" };
  return { ok: true, platform };
}

function randomToken(): string {
  return randomBytes(24).toString("base64url");
}

const stateKey = (state: string) => `lti:state:${state}`;
const LoginState = z.object({ platformId: z.string(), nonce: z.string() });

export interface LoginRequest {
  iss: string;
  login_hint: string;
  target_link_uri: string;
  lti_message_hint?: string | undefined;
  lti_deployment_id?: string | undefined;
  client_id?: string | undefined;
}

/**
 * The OIDC third-party login (LTI 1.3): remembers a state and nonce and
 * sends the browser on to the platform's authentication URL.
 */
export async function startLogin(request: LoginRequest): Promise<Result<{ location: string }>> {
  const found = await platformFor(request.iss, request.client_id);
  if (!found.ok) return found;
  const { platform } = found;
  if (platform.deploymentId && request.lti_deployment_id && request.lti_deployment_id !== platform.deploymentId) {
    return { ok: false, error: "This deployment is not registered with Vidcastx" };
  }
  const state = randomToken();
  const nonce = randomToken();
  await redis.set(stateKey(state), JSON.stringify({ platformId: platform.id, nonce }), "EX", LOGIN_SECONDS);

  const location = new URL(platform.authLoginUrl);
  const params: Record<string, string> = {
    scope: "openid",
    response_type: "id_token",
    response_mode: "form_post",
    prompt: "none",
    client_id: platform.clientId,
    redirect_uri: ltiToolUrls().launchUrl,
    login_hint: request.login_hint,
    state,
    nonce,
  };
  if (request.lti_message_hint !== undefined) params.lti_message_hint = request.lti_message_hint;
  for (const [name, value] of Object.entries(params)) location.searchParams.set(name, value);
  return { ok: true, location: location.toString() };
}

/** The state a login stored, taken once: a launch cannot be replayed. */
async function takeState(state: string): Promise<z.infer<typeof LoginState> | null> {
  const raw = await redis.getdel(stateKey(state));
  if (raw === null) return null;
  const parsed = LoginState.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

async function verifyLaunch(platform: LtiPlatformRow, idToken: string): Promise<Result<{ claims: Claims }>> {
  try {
    const { payload } = await jwtVerify(idToken, await platformKeys(platform.jwksUrl), {
      issuer: platform.issuer,
      audience: platform.clientId,
      algorithms: [TOOL_ALGORITHM],
    });
    const claims = LaunchClaims.safeParse(payload);
    if (!claims.success) return { ok: false, error: "The launch is not an LTI 1.3 launch Vidcastx understands" };
    return { ok: true, claims: claims.data };
  } catch (error) {
    if (error instanceof joseErrors.JOSEError) {
      console.warn(`[lti] Refused a launch from ${platform.issuer}: ${error.code}`, error);
      return { ok: false, error: "The launch's signature or dates could not be verified" };
    }
    if (error instanceof PlatformKeysError) {
      console.warn(`[lti] Could not read the keys of ${platform.issuer}`, error);
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export type LaunchOutcome =
  | { kind: "play"; url: string }
  | { kind: "pick"; session: string; orgId: string; frameOrigins: string[] }
  | { kind: "error"; error: string };

/** Where a platform's pages are, so the picker may be framed by them and no one else. */
function platformOrigins(platform: LtiPlatformRow): string[] {
  const origins = [platform.issuer, platform.authLoginUrl].flatMap((raw) =>
    URL.canParse(raw) ? [new URL(raw).origin] : [],
  );
  return [...new Set(origins)];
}

async function embedUrlFor(orgId: string, playbackId: string): Promise<string | null> {
  const [video] = await db
    .select({ playbackId: videos.playbackId, policy: videos.playbackPolicy })
    .from(videos)
    .where(and(eq(videos.orgId, orgId), eq(videos.playbackId, playbackId), isNull(videos.deletedAt)))
    .limit(1);
  if (!video) return null;
  const url = new URL(`${appUrl()}/embed/${encodeURIComponent(video.playbackId)}`);
  if (video.policy === "signed") {
    const { token } = await signPlaybackToken(video.playbackId, LTI_PLAYBACK_TOKEN_SECONDS);
    url.searchParams.set("token", token);
  }
  return url.toString();
}

const pickerKey = (session: string) => `lti:picker:${session}`;
const PickerSession = z.object({
  platformId: z.string(),
  deploymentId: z.string(),
  returnUrl: z.string(),
  data: z.string().optional(),
});

/** Every launch in a course would write otherwise: a few minutes' precision is enough. */
const LAUNCH_WRITE_MS = 5 * 60 * 1000;

async function noteLaunch(platformId: string, now = new Date()): Promise<void> {
  await db
    .update(ltiPlatforms)
    // A launch is not an edit: `updated_at` keeps its value.
    .set({ lastLaunchAt: now, updatedAt: sql`${ltiPlatforms.updatedAt}` })
    .where(
      and(
        eq(ltiPlatforms.id, platformId),
        or(isNull(ltiPlatforms.lastLaunchAt), lt(ltiPlatforms.lastLaunchAt, new Date(now.getTime() - LAUNCH_WRITE_MS))),
      ),
    );
}

/**
 * The platform's launch (`id_token` posted with the login's `state`): a
 * resource link plays its video; a Deep Linking request opens the picker.
 */
export async function completeLaunch(idToken: string, state: string): Promise<LaunchOutcome> {
  const login = await takeState(state);
  if (!login) return { kind: "error", error: "The launch expired or was already used. Open it again from the course." };
  const platform = await platformById(login.platformId);
  if (!platform) return { kind: "error", error: "This learning platform is no longer registered" };
  const verified = await verifyLaunch(platform, idToken);
  if (!verified.ok) return { kind: "error", error: verified.error };
  const { claims } = verified;
  if (claims.nonce !== login.nonce || !audienceFits(claims, platform.clientId)) {
    return { kind: "error", error: "The launch does not belong to this sign-in" };
  }
  const deploymentId = claims[CLAIM.deploymentId];
  if (platform.deploymentId && deploymentId !== platform.deploymentId) {
    return { kind: "error", error: "This deployment is not registered with Vidcastx" };
  }
  await noteLaunch(platform.id);

  if (claims[CLAIM.messageType] === "LtiDeepLinkingRequest") {
    const settings = claims[CLAIM.deepLinkingSettings];
    if (!settings?.accept_types.includes("ltiResourceLink")) {
      return { kind: "error", error: "The platform does not accept links to add here" };
    }
    const session = randomToken();
    const stored = {
      platformId: platform.id,
      deploymentId,
      returnUrl: settings.deep_link_return_url,
      data: settings.data,
    };
    await redis.set(pickerKey(session), JSON.stringify(stored), "EX", PICKER_SECONDS);
    return { kind: "pick", session, orgId: platform.orgId, frameOrigins: platformOrigins(platform) };
  }

  const playbackId = launchedPlaybackId(claims);
  if (!playbackId) return { kind: "error", error: "The link does not name a video" };
  const url = await embedUrlFor(platform.orgId, playbackId);
  if (!url) return { kind: "error", error: "This video is no longer available" };
  return { kind: "play", url };
}

async function readPicker(session: string): Promise<z.infer<typeof PickerSession> | null> {
  const raw = await redis.get(pickerKey(session));
  if (raw === null) return null;
  const parsed = PickerSession.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

/** The organization and framing origins of an open picker, or null once it expired. */
export async function pickerContext(session: string): Promise<{ orgId: string; frameOrigins: string[] } | null> {
  const picker = await readPicker(session);
  const platform = picker ? await platformById(picker.platformId) : undefined;
  return platform ? { orgId: platform.orgId, frameOrigins: platformOrigins(platform) } : null;
}

/** The organization's newest ready videos matching `query` in the title, for a picker, and how many match. */
export async function pickableVideos(
  orgId: string,
  query: string,
): Promise<{ videos: PickableVideo[]; total: number }> {
  const matching = and(
    eq(videos.orgId, orgId),
    eq(videos.status, "ready"),
    isNull(videos.deletedAt),
    // Taken down after a report: the course would open a video that does not play.
    isNull(videos.takenDownAt),
    query ? ilike(videos.title, likePattern(query)) : undefined,
  );
  const [rows, total] = await Promise.all([
    db
      .select({
        id: videos.id,
        title: videos.title,
        duration: videos.duration,
        playbackId: videos.playbackId,
        playbackPolicy: videos.playbackPolicy,
        poster: assets.storageKey,
      })
      .from(videos)
      .leftJoin(assets, and(eq(assets.videoId, videos.id), eq(assets.type, "thumbnail"), isNull(assets.deletedAt)))
      .where(matching)
      .orderBy(desc(videos.createdAt))
      .limit(PICKER_SIZE),
    db.$count(videos, matching),
  ]);
  const found = await Promise.all(
    rows.map(async ({ poster, playbackId, playbackPolicy, ...video }) => ({
      ...video,
      thumbnailUrl: await stillUrl(
        { playbackId, playbackPolicy },
        poster === null ? undefined : { storageKey: poster },
        "thumbnail",
      ),
    })),
  );
  return { videos: found, total };
}

/**
 * The picked video as a Deep Linking response: an LTI resource link that
 * launches it, signed with the tool's key, for the page to post back. The
 * picker closes.
 */
export async function answerDeepLink(
  session: string,
  videoId: string,
): Promise<Result<{ action: string; jwt: string; frameOrigins: string[] }>> {
  const picker = await readPicker(session);
  const platform = picker ? await platformById(picker.platformId) : undefined;
  if (!picker || !platform) return { ok: false, error: "The picker expired. Start again from the course." };
  const [video] = await db
    .select({ title: videos.title, playbackId: videos.playbackId, description: videos.description })
    .from(videos)
    .where(and(eq(videos.id, videoId), eq(videos.orgId, platform.orgId), isNull(videos.deletedAt)))
    .limit(1);
  if (!video) return { ok: false, error: "This video is no longer available" };
  await redis.del(pickerKey(session));

  const item = {
    type: "ltiResourceLink",
    title: video.title,
    ...(video.description ? { text: video.description.slice(0, 500) } : {}),
    url: `${ltiToolUrls().launchUrl}?${PLAYBACK_ID_PARAM}=${encodeURIComponent(video.playbackId)}`,
    custom: { [PLAYBACK_ID_PARAM]: video.playbackId },
    iframe: { width: 640, height: 360 },
  };
  const claims: Record<string, unknown> = {
    nonce: randomToken(),
    [CLAIM.messageType]: "LtiDeepLinkingResponse",
    [CLAIM.version]: "1.3.0",
    [CLAIM.deploymentId]: picker.deploymentId,
    [CLAIM.contentItems]: [item],
  };
  if (picker.data !== undefined) claims[CLAIM.deepLinkingData] = picker.data;
  const jwt = await new SignJWT(claims)
    .setProtectedHeader({ alg: TOOL_ALGORITHM, kid: platform.id, typ: "JWT" })
    .setIssuer(platform.clientId)
    .setAudience(platform.issuer)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(await toolSigningKey(platform.id, platform.toolPrivateKey));
  return { ok: true, action: picker.returnUrl, jwt, frameOrigins: platformOrigins(platform) };
}
