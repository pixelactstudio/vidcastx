import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { countLabel } from "#app/features/library/utils/browse";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { mapSettled } from "#app/lib/concurrency";
import { failureToast, reportFailure } from "#app/lib/error-notice";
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

/** How to take a finished action back. */
interface Undo {
  done: string;
  run: () => Promise<BulkOutcome>;
}

interface BulkOutcome {
  done: number;
  failed: number;
  /** Why the first of the failed ones was refused. */
  reason: string;
}

function outcomeOf(results: readonly PromiseSettledResult<unknown>[], what: string): BulkOutcome {
  const failures = results.filter((result) => result.status === "rejected");
  for (const failure of failures) console.error(what, failure.reason);
  return {
    done: results.length - failures.length,
    failed: failures.length,
    reason: errorMessage(failures[0]?.reason, ""),
  };
}

async function applyToAll(videoIds: readonly string[], action: BulkAction): Promise<BulkOutcome> {
  const results = await mapSettled(videoIds, BULK_CONCURRENCY, (videoId) => apply(videoId, action));
  return outcomeOf(results, `bulk ${action.kind} failed for a video`);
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
  undoOf?: (input: TInput) => Undo | null,
) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.videos(orgId) }),
    ]);
  }

  async function undo(action: Undo) {
    const { done, failed, reason } = await action.run();
    if (done > 0) toast.success(`${countLabel(done, "video")} ${action.done}`);
    if (failed > 0) failureToast(`${countLabel(failed, "video")} could not be ${action.done}`, reason);
    await refresh();
  }

  return useMutation({
    mutationFn: run,
    onSuccess: ({ done, failed, reason }, input) => {
      const verb = DONE[kind(input)];
      const reverse = undoOf?.(input) ?? null;
      if (done > 0) {
        const action = reverse && {
          label: "Undo",
          onClick: () => {
            void undo(reverse);
          },
        };
        toast.success(`${countLabel(done, "video")} ${verb}`, action ? { action } : {});
      }
      if (failed > 0) failureToast(`${countLabel(failed, "video")} could not be ${verb}`, reason);
    },
    onError: reportFailure("Could not change the videos"),
    onSettled: refresh,
  });
}

/**
 * Applies one action to many videos, one request each (the API has no batch endpoint), six at a time.
 * Every request runs even when some fail; the toast says how many worked and how many did not.
 */
export function useBulkVideoAction() {
  return useBulkMutation(
    async ({ videoIds, action }: BulkInput) => applyToAll(videoIds, action),
    ({ action }) => action.kind,
    undoBulk,
  );
}

interface BulkInput {
  videoIds: readonly string[];
  action: BulkAction;
  /** The folder each video was in, to put it back after a move. */
  folders?: ReadonlyMap<string, string | null>;
}

/** A move goes back to where each video was; a trashed video comes out again. */
function undoBulk({ videoIds, action, folders }: BulkInput): Undo | null {
  if (action.kind === "trash") {
    return { done: "restored", run: async () => applyToAll(videoIds, { kind: "restore" }) };
  }
  if (action.kind !== "move" || !folders) return null;
  return {
    done: "moved back",
    run: async () => {
      const outcomes = await mapSettled(videoIds, BULK_CONCURRENCY, async (videoId) =>
        apply(videoId, { kind: "move", folderId: folders.get(videoId) ?? null }),
      );
      return outcomeOf(outcomes, "could not move a video back");
    },
  };
}

/** Restores or permanently deletes everything in the trash, not only the page on screen. */
export function useWholeTrashAction() {
  return useBulkMutation(
    async (action: { kind: "restore" } | { kind: "delete" }) => applyToAll(await trashedVideoIds(), action),
    (action) => action.kind,
  );
}
