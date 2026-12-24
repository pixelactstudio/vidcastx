import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { uploads, uploadStatusEnum } from "@vidcastx/database/schema/upload-schema";

import { AiEnabled, AiLanguage, ExternalId, Passthrough } from "../videos/model";

const _uploadSelect = createSelectSchema(uploads);

/** One week: the longest an upload URL may stay valid. */
export const MAX_TIMEOUT_SECONDS = 7 * 24 * 60 * 60;
/** One hour: how long an upload URL stays valid unless the caller says otherwise. */
export const DEFAULT_TIMEOUT_SECONDS = 60 * 60;

// Public upload shape — an allowlist. The token hash and the S3 session id never leave the API.
export const UploadResponse = t.Pick(_uploadSelect, [
  "id",
  "videoId",
  "status",
  "corsOrigin",
  "timeoutSeconds",
  "expiresAt",
  "createdAt",
  "updatedAt",
]);

export const CreateUploadBody = t.Object({
  corsOrigin: t.String({
    minLength: 1,
    maxLength: 2048,
    description:
      "The browser origin allowed to use the upload URL, such as `https://app.example.com` (scheme, host and port; no path).",
  }),
  // How long the URL stays valid: one hour by default, at most a week (see the operation's description).
  timeoutSeconds: t.Optional(t.Integer({ minimum: 60, maximum: MAX_TIMEOUT_SECONDS })),
  video: t.Optional(
    t.Object(
      {
        title: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
        description: t.Optional(t.String({ maxLength: 5000 })),
        folderId: t.Optional(t.Nullable(t.String({ pattern: "^fld_" }))),
        visibility: t.Optional(t.Union([t.Literal("private"), t.Literal("public")])),
        externalId: t.Optional(t.Nullable(ExternalId)),
        passthrough: t.Optional(t.Nullable(Passthrough)),
        aiEnabled: t.Optional(t.Nullable(AiEnabled)),
        aiLanguage: t.Optional(t.Nullable(AiLanguage)),
      },
      { description: "Settings of the video the upload creates." },
    ),
  ),
});

export const CreatedUploadResponse = t.Composite([
  t.Pick(_uploadSelect, ["id", "videoId", "expiresAt"]),
  t.Object({
    url: t.String({
      description:
        "Where the browser uploads, with the multipart routes under it. It carries the secret upload token and is shown only here.",
    }),
    status: t.Literal("waiting"),
  }),
]);

export const ListUploadsQuery = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, default: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 10 })),
  // Not t.UnionEnum: it defaults to its first value, which would filter every list to `waiting`.
  status: t.Optional(t.Union(uploadStatusEnum.enumValues.map((value) => t.Literal(value)))),
});

export const UploadListResponse = t.Object({
  page: t.Numeric(),
  limit: t.Numeric(),
  total: t.Numeric(),
  uploads: t.Array(UploadResponse),
});

export const UploadIdParam = t.Object({
  id: t.String({ pattern: "^upl_" }),
});

export const UploadTokenParam = t.Object({
  token: t.String({ minLength: 1, maxLength: 200 }),
});

export { CodedErrorResponse as ErrorResponse } from "@server/lib/refusal";
