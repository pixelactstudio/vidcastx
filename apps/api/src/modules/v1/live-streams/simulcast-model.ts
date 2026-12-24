import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { simulcastTargets } from "@vidcastx/database/schema/live-stream-schema";

const _simulcastTargetSelect = createSelectSchema(simulcastTargets);

// Public simulcast target shape: an explicit allowlist (fail closed). `orgId` and the
// encrypted key never leave the API; the hint is replaced by its masked form.
export const SimulcastTargetResponse = t.Composite([
  t.Pick(_simulcastTargetSelect, [
    "id",
    "liveStreamId",
    "name",
    "url",
    "enabled",
    "status",
    "lastError",
    "statusChangedAt",
    "createdAt",
    "updatedAt",
  ]),
  t.Object({
    streamKeyHint: t.String({
      description: "The stream key, masked: at most its last 4 characters (`••••a1b2`). The key is never returned.",
    }),
  }),
]);

export const SimulcastTargetListResponse = t.Object({
  simulcastTargets: t.Array(SimulcastTargetResponse),
});

const Name = t.String({ minLength: 1, maxLength: 100, description: 'A label, such as "YouTube".' });
const Url = t.String({
  minLength: 1,
  maxLength: 2048,
  description:
    "The platform's RTMP or RTMPS server, without the key (`rtmp://a.rtmp.youtube.com/live2`, `rtmps://…`). It must resolve to a public address.",
});
const StreamKey = t.String({
  minLength: 1,
  maxLength: 512,
  description: "The platform's stream key. Stored encrypted; never returned.",
});

export const CreateSimulcastTargetBody = t.Object({
  name: Name,
  url: Url,
  streamKey: StreamKey,
  enabled: t.Optional(t.Boolean({ description: "Forward to this target while the stream is live. Default true." })),
});

export const UpdateSimulcastTargetBody = t.Partial(CreateSimulcastTargetBody);

export const SimulcastTargetsParam = t.Object({ id: t.String({ pattern: "^ls_" }) });

export const SimulcastTargetParam = t.Object({
  id: t.String({ pattern: "^ls_" }),
  targetId: t.String({ pattern: "^sct_" }),
});

export const DeleteSimulcastTargetResponse = t.Object({
  status: t.Literal("deleted"),
  id: t.String(),
});
