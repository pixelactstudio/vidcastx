import { API_KEY_SCOPES } from "@server/auth/scopes";
import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { apiKeys } from "@vidcastx/database/schema/api-key-schema";

const _apiKeySelect = createSelectSchema(apiKeys);

const Scope = t.UnionEnum(API_KEY_SCOPES);

const Scopes = t.Array(Scope, {
  minItems: 1,
  uniqueItems: true,
  description:
    "What the key may do. `admin` is everything an API key can do; otherwise one `<resource>:read` or `<resource>:write` per resource (`write` includes `read`). Resources: `videos` (videos, folders, captions, search, AI), `uploads` (direct uploads), `playback` (playback tokens and share links), `live` (live streams), `webhooks` and `organization` (settings).",
});

/** Public key shape: allowlist. `hash`, `orgId` and the creator's user ID stay internal. */
export const ApiKeyResponse = t.Composite([
  t.Pick(_apiKeySelect, ["id", "name", "prefix", "expiresAt", "lastUsedAt", "revokedAt", "createdAt"]),
  t.Object({
    type: t.Union([t.Literal("owner"), t.Literal("service")], {
      description:
        "`owner` while the key's creator is an owner of the organization, `service` otherwise. A label only: `scopes` decide what the key may do.",
    }),
    scopes: Scopes,
    createdBy: t.Nullable(
      t.Object(
        { name: t.String(), email: t.String() },
        { description: "Who created the key; null once that account is deleted" },
      ),
    ),
  }),
]);

/** Returned once, on creation: the only time the secret is visible. */
export const CreatedApiKeyResponse = t.Composite([ApiKeyResponse, t.Object({ secret: t.String() })]);

export const ApiKeyListResponse = t.Object({ keys: t.Array(ApiKeyResponse) });

const ApiKeyName = t.String({ minLength: 1, maxLength: 100 });

export const CreateApiKeyBody = t.Object({
  name: ApiKeyName,
  scopes: t.Optional(Scopes),
  expiresAt: t.Optional(
    t.String({
      format: "date-time",
      description:
        "When the key stops working on its own; it must be in the future. Omit for a key that never expires.",
    }),
  ),
});

export const UpdateApiKeyBody = t.Object({ name: t.Optional(ApiKeyName), scopes: t.Optional(Scopes) });

export const ApiKeyIdParam = t.Object({
  id: t.String({ pattern: "^key_" }),
});

export const RevokeApiKeyResponse = t.Object({
  status: t.Literal("revoked"),
  id: t.String(),
});

export const ErrorResponse = t.Object({ error: t.String() });
