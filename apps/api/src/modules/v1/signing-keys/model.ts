import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { playbackSigningKeys } from "@vidcastx/database/schema/playback-schema";

const _signingKeySelect = createSelectSchema(playbackSigningKeys);

/** Public shape: allowlist. The organization and the creator's user ID stay internal. */
export const SigningKeyResponse = t.Composite([
  t.Pick(_signingKeySelect, ["id", "name", "algorithm", "publicKey", "lastUsedAt", "revokedAt", "createdAt"]),
  t.Object({
    createdBy: t.Nullable(
      t.Object(
        { name: t.String() },
        { description: "Who created the key; null for an API key's, or once that account is deleted" },
      ),
    ),
  }),
]);

/** Returned once, on creation: the only time the private key is visible. */
export const CreatedSigningKeyResponse = t.Composite([
  SigningKeyResponse,
  t.Object({
    privateKey: t.String({
      description:
        "The private key, PKCS #8 PEM. Sign playback tokens with it (RS256, `kid` set to the key's `id`). It is shown only here.",
    }),
  }),
]);

export const SigningKeyListResponse = t.Object({ signingKeys: t.Array(SigningKeyResponse) });

export const CreateSigningKeyBody = t.Object({ name: t.String({ minLength: 1, maxLength: 100 }) });

export const SigningKeyIdParam = t.Object({ id: t.String({ pattern: "^skey_" }) });

export const RevokeSigningKeyResponse = t.Object({ status: t.Literal("revoked"), id: t.String() });

export const ErrorResponse = t.Object({ error: t.String() });
