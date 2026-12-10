import { autoPostPage, errorPage, pickerPage } from "@server/lti/html";
import {
  answerDeepLink,
  completeLaunch,
  pickableVideos,
  pickerContext,
  startLogin,
  toolJwks,
} from "@server/lti/service";
import { Elysia, t } from "elysia";

type Headers = Record<string, string | number>;

/** A page for the platform's frame: HTML, and framed only by `origins` (any site for an error page). */
function asPage(headers: Headers, origins: string[] | "any"): void {
  headers["content-type"] = "text/html; charset=utf-8";
  delete headers["x-frame-options"];
  headers["content-security-policy"] = `frame-ancestors ${origins === "any" ? "*" : origins.join(" ")}`;
  headers["cache-control"] = "no-store";
}

/** Sends the browser on to `location`; the handler then answers 302. */
function sendTo(headers: Headers, location: string): void {
  headers.location = location;
  headers["cache-control"] = "no-store";
}

const LoginParams = t.Object({
  iss: t.String({ minLength: 1 }),
  login_hint: t.String({ minLength: 1 }),
  target_link_uri: t.String({ minLength: 1 }),
  lti_message_hint: t.Optional(t.String()),
  lti_deployment_id: t.Optional(t.String()),
  client_id: t.Optional(t.String()),
});

const PickerQuery = t.Object({ session: t.String({ minLength: 1 }), q: t.Optional(t.String({ maxLength: 200 })) });

const Html = t.String({ description: "An HTML page" });
const pageResponses = { 200: Html, 302: t.Literal(""), 400: Html };

/**
 * The LTI 1.3 tool (MKT-26): the endpoints a learning platform calls. A
 * course link plays its video in the platform's frame; Deep Linking lets a
 * teacher pick the video. Platforms are registered per organization with
 * `/v1/organization/lti/platforms`. Left out of the API reference: these are
 * protocol endpoints, described in the LMS guide.
 */
export const ltiController = new Elysia({ prefix: "/lti", name: "lti-controller" })
  .get(
    "/jwks",
    async function getLtiToolKeys({ set }) {
      set.headers["cache-control"] = "public, max-age=300";
      return toolJwks();
    },
    { response: { 200: t.Object({ keys: t.Array(t.Record(t.String(), t.Unknown())) }) } },
  )
  .get(
    "/login",
    async function startLtiLoginByGet({ query, set, status }) {
      const login = await startLogin(query);
      if (!login.ok) {
        asPage(set.headers, "any");
        return status(400, errorPage(login.error));
      }
      sendTo(set.headers, login.location);
      return status(302, "");
    },
    { query: LoginParams, response: pageResponses },
  )
  .post(
    "/login",
    async function startLtiLoginByPost({ body, set, status }) {
      const login = await startLogin(body);
      if (!login.ok) {
        asPage(set.headers, "any");
        return status(400, errorPage(login.error));
      }
      sendTo(set.headers, login.location);
      return status(302, "");
    },
    { body: LoginParams, response: pageResponses },
  )
  .post(
    "/launch",
    async function launchLtiLink({ body, set, status }) {
      const launch = await completeLaunch(body.id_token, body.state);
      switch (launch.kind) {
        case "play": {
          sendTo(set.headers, launch.url);
          return status(302, "");
        }
        case "pick": {
          asPage(set.headers, launch.frameOrigins);
          const videos = await pickableVideos(launch.orgId, "");
          return pickerPage({ session: launch.session, query: "", videos });
        }
        case "error": {
          asPage(set.headers, "any");
          return status(400, errorPage(launch.error));
        }
      }
    },
    { body: t.Object({ id_token: t.String(), state: t.String() }), response: pageResponses },
  )
  .get(
    "/deep-link",
    async function searchLtiPicker({ query, set, status }) {
      const picker = await pickerContext(query.session);
      if (!picker) {
        asPage(set.headers, "any");
        return status(400, errorPage("The picker expired. Start again from the course."));
      }
      asPage(set.headers, picker.frameOrigins);
      const search = query.q?.trim() ?? "";
      return pickerPage({ session: query.session, query: search, videos: await pickableVideos(picker.orgId, search) });
    },
    { query: PickerQuery, response: pageResponses },
  )
  .post(
    "/deep-link",
    async function answerLtiPicker({ body, set, status }) {
      const answer = await answerDeepLink(body.session, body.videoId);
      if (!answer.ok) {
        asPage(set.headers, "any");
        return status(400, errorPage(answer.error));
      }
      asPage(set.headers, answer.frameOrigins);
      return autoPostPage(answer.action, { JWT: answer.jwt });
    },
    {
      body: t.Object({ session: t.String({ minLength: 1 }), videoId: t.String({ minLength: 1 }) }),
      response: pageResponses,
    },
  );
