import type { Treaty } from "@elysiajs/eden";

import type { api } from "#app/lib/api";

export type BrowseResult = Treaty.Data<typeof api.api.v1.folders.browse.get>;
export type FolderSummary = BrowseResult["folders"][number];
export type LibraryVideo = BrowseResult["videos"][number];
export type Breadcrumb = BrowseResult["ancestors"][number];
