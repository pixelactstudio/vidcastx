import { accessControl } from "@server/auth";
import { preferencesOf, updatePreferences } from "@server/notifications/preferences";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

const ErrorResponse = t.Object({ error: t.String() });

const fields = {
  videoFailed: t.Boolean({ description: "A video you uploaded failed to process. On by default." }),
  videoReady: t.Boolean({ description: "A video you uploaded is ready to play. Off by default." }),
  recordingReady: t.Boolean({
    description: "The recording of a live stream you created is ready, or failed. On by default.",
  }),
  memberJoined: t.Boolean({
    description: "Someone joined an organization you own or administer. On by default.",
  }),
  reviewRequests: t.Boolean({
    description: "Someone asked for a review of a video in an organization you own or administer. On by default.",
  }),
  weeklySummary: t.Boolean({
    description: "Once a week, each of your organizations' views, watch time and videos. Off by default.",
  }),
};

const PreferencesResponse = t.Object(fields);
const UpdatePreferencesBody = t.Partial(t.Object(fields));

const NO_USER = "API keys have no notification settings; sign in instead";

/**
 * The signed-in person's product emails (CFGO-11): which ones they get. The
 * settings are their own and apply in every organization they belong to.
 */
export const notificationPreferencesController = new Elysia({
  prefix: "/me/notifications",
  name: "notification-preferences-controller",
})
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function getNotificationPreferences({ principal, status }) {
      if (principal.userId === null) return status(403, { error: NO_USER });
      return preferencesOf(principal.userId);
    },
    {
      requireSession: true,
      detail: operation("System", "Get your notification settings", {
        auth: "session",
        description:
          "Which product emails you get: a failed or finished upload, a live recording, a new member, a review request, the weekly summary. They go to your account's address, in every organization you belong to.",
      }),
      response: { 200: PreferencesResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )
  .patch(
    "/",
    async function updateNotificationPreferences({ principal, body, status }) {
      if (principal.userId === null) return status(403, { error: NO_USER });
      return updatePreferences(principal.userId, body);
    },
    {
      requireSession: true,
      detail: operation("System", "Change your notification settings", {
        auth: "session",
        description: "Send only what changes. The others keep their value.",
      }),
      body: UpdatePreferencesBody,
      response: { 200: PreferencesResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );
