import type { ResumableUpload } from "#app/features/uploads/utils/upload-resume";
import {
  parseResumable,
  removeResumable,
  RESUME_STORAGE_KEY,
  upsertResumable,
} from "#app/features/uploads/utils/upload-resume";

type Listener = () => void;

const NONE: ResumableUpload[] = [];

function readStorage(): ResumableUpload[] {
  try {
    return parseResumable(globalThis.localStorage.getItem(RESUME_STORAGE_KEY), Date.now());
  } catch (error) {
    // Blocked storage (private windows, site settings): uploads simply cannot resume after a refresh.
    console.warn("could not read the unfinished uploads", error);
    return [];
  }
}

function writeStorage(list: readonly ResumableUpload[]): void {
  try {
    if (list.length === 0) globalThis.localStorage.removeItem(RESUME_STORAGE_KEY);
    else globalThis.localStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(list));
  } catch (error) {
    console.warn("could not remember the unfinished uploads", error);
  }
}

/**
 * Multipart uploads this browser started and has not finished, kept in local storage so they can
 * be resumed after a refresh, a closed tab or a lost connection. Read lazily (never on the server).
 */
function createResumableStore() {
  let list: ResumableUpload[] | null = null;
  const listeners = new Set<Listener>();

  function current(): ResumableUpload[] {
    list ??= readStorage();
    return list;
  }

  function update(next: ResumableUpload[]) {
    list = next;
    writeStorage(next);
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot: (): ResumableUpload[] => (typeof window === "undefined" ? NONE : current()),
    getServerSnapshot: (): ResumableUpload[] => NONE,
    subscribe: (listener: Listener): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    lookup: (videoId: string): ResumableUpload | undefined => current().find((entry) => entry.videoId === videoId),
    save: (upload: ResumableUpload) => {
      update(upsertResumable(current(), upload));
    },
    forget: (videoId: string) => {
      if (!current().some((entry) => entry.videoId === videoId)) return;
      update(removeResumable(current(), videoId));
    },
  };
}

export const resumableStore = createResumableStore();
