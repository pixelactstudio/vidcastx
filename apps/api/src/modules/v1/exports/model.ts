import { t } from "elysia";

import { DATA_EXPORT_KINDS, DATA_EXPORT_STATUSES } from "@vidcastx/database/schema/export-schema";

export { CodedErrorResponse as ErrorResponse } from "@server/lib/refusal";

export const ExportResponse = t.Object({
  id: t.String(),
  kind: t.UnionEnum([...DATA_EXPORT_KINDS], {
    description: "`organization`: everything; `discovery`: the videos a search matched; `account`: one person's data.",
  }),
  query: t.Nullable(t.String({ description: "The words a discovery export searched." })),
  status: t.UnionEnum([...DATA_EXPORT_STATUSES]),
  byteSize: t.Nullable(t.Number({ description: "Size of the JSON file, once ready." })),
  videoCount: t.Nullable(t.Number({ description: "Videos in the export, once ready." })),
  error: t.Nullable(t.String({ description: "Why it failed." })),
  createdAt: t.Date(),
  completedAt: t.Nullable(t.Date()),
  expiresAt: t.Nullable(t.Date({ description: "When the file is deleted." })),
});

export const ExportListResponse = t.Object({ data: t.Array(ExportResponse) });

export const ExportDownloadResponse = t.Object({
  url: t.String({ description: "A link to the JSON file, valid for 15 minutes." }),
});

export const ExportIdParams = t.Object({ id: t.String() });
