import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { countLabel } from "#app/features/library/utils/browse";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { mapSettled } from "#app/lib/concurrency";
import { queryKeys } from "#app/lib/query-keys";

/** One change applied to every selected video. */
export type BulkAction =
  | { kind: "move"; folderId: string | null }
  | { kind: "visibility"; visibility: "private" | "public" }
  | { kind: "pin"; pinned: boolean }
  | { kind: "trash" }
  | { kind: "restore" }
  | { kind: "delete" };

const DONE = {
  move: "moved",
  visibility: "updated",
  pin: "updated",
  trash: "moved to the trash",
  restore: "restored",
  delete: "deleted permanently",
} as const satisfies Record<BulkAction["kind"], string>;

async function apply(videoId: string, action: BulkAction): Promise<unknown> {
  const video = api.api.v1.videos({ id: videoId });
  switch (action.kind) {
    case "move": {
      return unwrap(await video.patch({ folderId: action.folderId }));
    }
    case "visibility": {
      return unwrap(await video.patch({ visibility: action.visibility }));
    }
    case "pin": {
      return unwrap(await video.patch({ pinned: action.pinned }));
    }
    case "trash": {
      return unwrap(await video.delete());
    }
    case "restore": {
      return unwrap(await video.restore.post());
    }
    case "delete": {
      return unwrap(await video.permanent.delete());
    }
  }
}

/** Requests a bulk action keeps in flight at once, so a large selection does not flood the API. */
const BULK_CONCURRENCY = 6;

interface BulkOutcome {
  done: number;
  failed: number;
}

async function applyToAll(videoIds: readonly string[], action: BulkAction): Promise<BulkOutcome> {
  const results = await mapSettled(videoIds, BULK_CONCURRENCY, (videoId) => apply(videoId, action));
  const failures = results.filter((result) => result.status === "rejected");
  for (const failure of failures) console.error(`bulk ${action.kind} failed for a video`, failure.reason);
  return { done: results.length - failures.length, failed: failures.length };
}

const TRASH_PAGE_LIMIT = 100;

/** Every video id in the trash, read a page at a time (the list caps a page at 100). */
async function trashedVideoIds(): Promise<string[]> {
  const ids: string[] = [];
  for (let page = 1; ; page += 1) {
    const result = unwrap(await api.api.v1.videos.get({ query: { trashed: true, page, limit: TRASH_PAGE_LIMIT } }));
    ids.push(...result.videos.map((video) => video.id));
    if (result.videos.length < TRASH_PAGE_LIMIT || ids.length >= result.total) return ids;
  }
}

function useBulkMutation<TInput>(
  run: (input: TInput) => Promise<BulkOutcome>,
  kind: (input: TInput) => BulkAction["kind"],
) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: run,
    onSuccess: ({ done, failed }, input) => {
      const verb = DONE[kind(input)];
      if (done > 0) toast.success(`${countLabel(done, "video")} ${verb}`);
      if (failed > 0) toast.error(`${countLabel(failed, "video")} could not be ${verb}`);
    },
    onError: (error) => {
      console.error("bulk video action failed", error);
      toast.error("Could not change the videos");
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.videos(orgId) }),
      ]);
    },
  });
}

/**
 * Applies one action to many videos, one request each (the API has no batch endpoint), six at a time.
 * Every request runs even when some fail; the toast says how many worked and how many did not.
 */
export function useBulkVideoAction() {
  return useBulkMutation(
    async ({ videoIds, action }: { videoIds: readonly string[]; action: BulkAction }) => applyToAll(videoIds, action),
    ({ action }) => action.kind,
  );
}

/** Restores or permanently deletes everything in the trash, not only the page on screen. */
export function useWholeTrashAction() {
  return useBulkMutation(
    async (action: { kind: "restore" } | { kind: "delete" }) => applyToAll(await trashedVideoIds(), action),
    (action) => action.kind,
  );
}
