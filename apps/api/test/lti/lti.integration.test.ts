import { app } from "@server/app";
import { CLAIM } from "@server/lti/claims";
import { escapeHtml } from "@server/lti/html";
import { jwksCacheKey } from "@server/lti/platform-keys";
import { pickableVideos } from "@server/lti/service";
import { webhookSettings } from "@server/webhooks/settings";
import { createLocalJWKSet, exportJWK, generateKeyPair, jwtVerify, SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { redis } from "@vidcastx/redis";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();

const LTI = "http://localhost:4001/api/lti";
const PLATFORM = {
  name: "Course site",
  issuer: "https://lms.example.test",
  clientId: "client-1",
  deploymentId: "deployment-1",
  authLoginUrl: "https://lms.example.test/auth",
  jwksUrl: "https://lms.example.test/jwks",
};
const PLATFORM_KID = "platform-key";
const RETURN_URL = "https://lms.example.test/deep-link-return";

const Jwks = z.object({ keys: z.array(z.looseObject({ kty: z.string() })) });

let platformKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
let platformJwks = "";
const allowPrivate = webhookSettings.allowPrivateUrls;

beforeAll(async () => {
  // No DNS in the tests: the platform's URLs are taken as they are.
  webhookSettings.allowPrivateUrls = true;
  const pair = await generateKeyPair("RS256", { extractable: true });
  platformKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: PLATFORM_KID, alg: "RS256" };
  platformJwks = JSON.stringify({ keys: [jwk] });
});

beforeEach(async () => {
  // The platform's key set as the tool would have fetched it: nothing leaves the test.
  await redis.set(jwksCacheKey(PLATFORM.jwksUrl), platformJwks);
});

afterAll(() => {
  webhookSettings.allowPrivateUrls = allowPrivate;
});

async function register(headers: { cookie: string }) {
  const created = await api.v1.organization.lti.platforms.post(PLATFORM, { headers });
  expect(created.status).toBe(201);
  return created.data;
}

/** The platform starts a login; returns the state and nonce the tool sends on to the platform. */
async function login() {
  const query = new URLSearchParams({
    iss: PLATFORM.issuer,
    login_hint: "learner-1",
    target_link_uri: `${LTI}/launch`,
    client_id: PLATFORM.clientId,
    lti_deployment_id: PLATFORM.deploymentId,
  });
  const response = await app.handle(new Request(`${LTI}/login?${query.toString()}`));
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get("location") ?? "");
  expect(location.origin + location.pathname).toBe(PLATFORM.authLoginUrl);
  expect(location.searchParams.get("redirect_uri")).toBe(`${LTI}/launch`);
  expect(location.searchParams.get("client_id")).toBe(PLATFORM.clientId);
  return { state: location.searchParams.get("state") ?? "", nonce: location.searchParams.get("nonce") ?? "" };
}

function idToken(nonce: string, claims: Record<string, unknown>) {
  return new SignJWT({
    nonce,
    [CLAIM.version]: "1.3.0",
    [CLAIM.deploymentId]: PLATFORM.deploymentId,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: PLATFORM_KID })
    .setIssuer(PLATFORM.issuer)
    .setAudience(PLATFORM.clientId)
    .setSubject("learner-1")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(platformKey);
}

function postForm(path: string, fields: Record<string, string>) {
  return app.handle(
    new Request(`${LTI}${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    }),
  );
}

function hiddenField(html: string, name: string): string {
  const match = new RegExp(`name="${name}" value="([^"]+)"`).exec(html);
  if (!match?.[1]) throw new Error(`no ${name} field in the page`);
  return match[1].replaceAll("&amp;", "&");
}

describe("registering a learning platform (MKT-26)", () => {
  it("gives the tool's URLs, keeps the private key in, and is for owners and admins", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const platform = await register(owner.headers);
    expect(platform).toMatchObject({ issuer: PLATFORM.issuer, clientId: PLATFORM.clientId });
    expect(JSON.stringify(platform)).not.toContain("toolPrivateKey");

    const list = await api.v1.organization.lti.platforms.get({ headers: owner.headers });
    expect(list.data?.tool).toEqual({
      loginUrl: `${LTI}/login`,
      launchUrl: `${LTI}/launch`,
      deepLinkingUrl: `${LTI}/launch`,
      jwksUrl: `${LTI}/jwks`,
    });
    expect(list.data?.data).toHaveLength(1);
    expect(list.data?.data[0]?.lastLaunchAt).toBeNull();

    const keys = Jwks.parse(await (await app.handle(new Request(`${LTI}/jwks`))).json());
    expect(keys.keys).toEqual([expect.objectContaining({ kid: platform?.id, kty: "RSA", alg: "RS256" })]);
    expect(keys.keys[0]).not.toHaveProperty("d");

    expect((await api.v1.organization.lti.platforms.post(PLATFORM, { headers: owner.headers })).status).toBe(409);
    expect((await api.v1.organization.lti.platforms.get({ headers: member.headers })).status).toBe(403);
  });
});

describe("launching a course link (MKT-26)", () => {
  it("plays the video named by the link, once per login", async () => {
    const owner = await createSession();
    await register(owner.headers);
    const video = await insertVideo(owner.orgId, { status: "ready", title: "Week 1 lecture" });

    const { state, nonce } = await login();
    const token = await idToken(nonce, {
      [CLAIM.messageType]: "LtiResourceLinkRequest",
      [CLAIM.custom]: { playback_id: video.playbackId },
    });
    const launched = await postForm("/launch", { id_token: token, state });
    expect(launched.status).toBe(302);
    const location = new URL(launched.headers.get("location") ?? "");
    expect(location.pathname).toBe(`/embed/${video.playbackId}`);
    // A private video gets a playback token.
    expect(location.searchParams.get("token")).toBeTruthy();

    const list = await api.v1.organization.lti.platforms.get({ headers: owner.headers });
    expect(list.data?.data[0]?.lastLaunchAt).toBeInstanceOf(Date);

    const replayed = await postForm("/launch", { id_token: token, state });
    expect(replayed.status).toBe(400);
    expect(await replayed.text()).toContain("expired or was already used");
  });

  it("refuses a launch for another sign-in or unsigned by the platform", async () => {
    const owner = await createSession();
    await register(owner.headers);
    const video = await insertVideo(owner.orgId, { status: "ready" });
    const claims = { [CLAIM.messageType]: "LtiResourceLinkRequest", [CLAIM.custom]: { playback_id: video.playbackId } };

    const first = await login();
    const wrongNonce = await postForm("/launch", { id_token: await idToken("other", claims), state: first.state });
    expect(wrongNonce.status).toBe(400);
    expect(wrongNonce.headers.get("content-security-policy")).toBe("frame-ancestors *");

    const second = await login();
    const { privateKey } = await generateKeyPair("RS256");
    const forged = await new SignJWT({ nonce: second.nonce, ...claims })
      .setProtectedHeader({ alg: "RS256", kid: PLATFORM_KID })
      .setIssuer(PLATFORM.issuer)
      .setAudience(PLATFORM.clientId)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    const refused = await postForm("/launch", { id_token: forged, state: second.state });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain("could not be verified");
  });

  it("refuses a platform that is not registered, or no longer", async () => {
    const owner = await createSession();
    const platform = await register(owner.headers);
    await api.v1.organization.lti.platforms({ platformId: platform?.id ?? "" }).delete(undefined, {
      headers: owner.headers,
    });
    const query = new URLSearchParams({ iss: PLATFORM.issuer, login_hint: "x", target_link_uri: `${LTI}/launch` });
    const response = await app.handle(new Request(`${LTI}/login?${query.toString()}`));
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("not registered");
  });
});

describe("the picker's videos", () => {
  it("come with a poster and how many match, without taken-down ones", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "ready", visibility: "public", title: "Week 1" });
    await insertAsset(video.id, "thumbnail", `thumbnails/${owner.orgId}/${video.id}.jpg`);
    await insertVideo(owner.orgId, { status: "ready", title: "Week 2", takenDownAt: new Date() });
    await insertVideo(owner.orgId, { status: "ready", title: "Other" });

    const found = await pickableVideos(owner.orgId, "week");
    expect(found).toMatchObject({ total: 1, videos: [{ id: video.id }] });
    expect(found.videos[0]?.thumbnailUrl).toContain(`/${video.playbackId}/thumbnail.jpg`);
    expect(found.videos[0]).not.toHaveProperty("playbackId");
  });
});

describe("Deep Linking (MKT-26)", () => {
  it("lets a teacher pick a video and posts a signed link back to the platform", async () => {
    const owner = await createSession();
    const platform = await register(owner.headers);
    const video = await insertVideo(owner.orgId, { status: "ready", title: "Week 1 <lecture>" });
    await insertVideo(owner.orgId, { status: "processing", title: "Week 2 lecture" });

    const { state, nonce } = await login();
    const token = await idToken(nonce, {
      [CLAIM.messageType]: "LtiDeepLinkingRequest",
      [CLAIM.deepLinkingSettings]: {
        deep_link_return_url: RETURN_URL,
        accept_types: ["ltiResourceLink"],
        data: "opaque-data",
      },
    });
    const picker = await postForm("/launch", { id_token: token, state });
    expect(picker.status).toBe(200);
    expect(picker.headers.get("x-frame-options")).toBeNull();
    expect(picker.headers.get("content-security-policy")).toBe(`frame-ancestors ${PLATFORM.issuer}`);
    const page = await picker.text();
    expect(page).toContain(escapeHtml("Week 1 <lecture>"));
    expect(page).not.toContain("Week 2 lecture");
    const session = hiddenField(page, "session");

    const searched = await app.handle(new Request(`${LTI}/deep-link?session=${session}&q=nothing`));
    expect(await searched.text()).toContain("No ready video matches.");

    const answer = await postForm("/deep-link", { session, videoId: video.id });
    expect(answer.status).toBe(200);
    const html = await answer.text();
    expect(html).toContain(`action="${RETURN_URL}"`);

    const keys = Jwks.parse(await (await app.handle(new Request(`${LTI}/jwks`))).json());
    const { payload, protectedHeader } = await jwtVerify(hiddenField(html, "JWT"), createLocalJWKSet(keys), {
      issuer: PLATFORM.clientId,
      audience: PLATFORM.issuer,
    });
    expect(protectedHeader.kid).toBe(platform?.id);
    expect(payload[CLAIM.messageType]).toBe("LtiDeepLinkingResponse");
    expect(payload[CLAIM.deepLinkingData]).toBe("opaque-data");
    expect(payload[CLAIM.contentItems]).toEqual([
      expect.objectContaining({
        type: "ltiResourceLink",
        title: "Week 1 <lecture>",
        custom: { playback_id: video.playbackId },
      }),
    ]);

    // The picker closes once it answered.
    expect((await postForm("/deep-link", { session, videoId: video.id })).status).toBe(400);
  });
});
