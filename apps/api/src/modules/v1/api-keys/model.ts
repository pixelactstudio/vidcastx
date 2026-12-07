import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { apiKeys } from "@vidcastx/database/schema/api-key-schema";

const _apiKeySelect = createSelectSchema(apiKeys);

/** Public key shape: allowlist. `hash`, `orgId` and `createdBy` stay internal. */
export const ApiKeyResponse = t.Pick(_apiKeySelect, ["id", "name", "prefix", "lastUsedAt", "revokedAt", "createdAt"]);

/** Returned once, on creation: the only time the secret is visible. */
export const CreatedApiKeyResponse = t.Composite([ApiKeyResponse, t.Object({ secret: t.String() })]);

export const ApiKeyListResponse = t.Object({ keys: t.Array(ApiKeyResponse) });

export const CreateApiKeyBody = t.Object({
  name: t.String({ minLength: 1, maxLength: 100 }),
});

export const ApiKeyIdParam = t.Object({
  id: t.String({ pattern: "^key_" }),
});

export const RevokeApiKeyResponse = t.Object({
  status: t.Literal("revoked"),
  id: t.String(),
});

export const ErrorResponse = t.Object({ error: t.String() });
