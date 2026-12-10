import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { apiKeys } from "@vidcastx/database/schema/api-key-schema";

const _apiKeySelect = createSelectSchema(apiKeys);

/** Public key shape: allowlist. `hash`, `orgId` and the creator's user ID stay internal. */
export const ApiKeyResponse = t.Composite([
  t.Pick(_apiKeySelect, ["id", "name", "prefix", "lastUsedAt", "revokedAt", "createdAt"]),
  t.Object({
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

export const CreateApiKeyBody = t.Object({ name: ApiKeyName });

export const UpdateApiKeyBody = t.Object({ name: ApiKeyName });

export const ApiKeyIdParam = t.Object({
  id: t.String({ pattern: "^key_" }),
});

export const RevokeApiKeyResponse = t.Object({
  status: t.Literal("revoked"),
  id: t.String(),
});

export const ErrorResponse = t.Object({ error: t.String() });
