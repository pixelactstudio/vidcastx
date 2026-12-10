import { scheduleAiBackfill } from "@server/ai/schedule";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

const BackfillBody = t.Optional(
  t.Object({
    limit: t.Optional(
      t.Integer({ minimum: 1, maximum: 500, default: 100, description: "Most videos to queue in this call" }),
    ),
  }),
);

const BackfillResponse = t.Object({
  queued: t.Integer({ description: "Videos queued by this call" }),
  more: t.Boolean({ description: "More videos are waiting: call again once these are processed" }),
});

const ErrorResponse = t.Object({ error: t.String() });

/** Organization-wide AI actions. */
export const aiController = new Elysia({ prefix: "/ai", name: "ai-controller" })
  .use(accessControl)
  .guard({ principal: true })
  .post(
    "/backfill",
    async function backfillAi({ body, principal, status }) {
      const result = await scheduleAiBackfill(principal.orgId, body?.limit ?? 100);
      if (!result.ok) return status(409, { error: "AI is not configured on this server" });
      return { queued: result.queued, more: result.more };
    },
    {
      requireManager: true,
      detail: operation("Videos", "Run AI on the existing library", {
        description:
          "Queues AI (transcript, captions, chapters, summary, search index) for ready videos that have no transcript yet, oldest first, such as videos uploaded before AI was configured. Videos whose AI is turned off are skipped. The AI worker works through the queue at its own pace; call again while `more` is true. Needs an owner or admin role (API keys qualify).",
      }),
      body: BackfillBody,
      response: { 200: BackfillResponse, 401: ErrorResponse, 403: ErrorResponse, 409: ErrorResponse },
    },
  );
