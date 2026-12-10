/** Where the anonymous viewer ID lives in the browser. Shared with the Vidcastx web app. */
export const VIEWER_ID_KEY = "vidcastx:viewer-id";

/** What `POST /api/v1/playback/:playbackId/views` accepts as a `viewerId`. */
export const VIEWER_ID_PATTERN = /^[\w-]{8,64}$/;

/** The part of `Storage` the viewer ID needs. */
export interface ViewerStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function read(storage: ViewerStorage | null): string | null {
  try {
    const stored = storage?.getItem(VIEWER_ID_KEY) ?? null;
    return stored !== null && VIEWER_ID_PATTERN.test(stored) ? stored : null;
  } catch (error) {
    // Blocked storage (private windows, site settings) just means the ID is not remembered.
    console.warn("could not read the viewer id", error);
    return null;
  }
}

function write(storage: ViewerStorage | null, id: string): void {
  try {
    storage?.setItem(VIEWER_ID_KEY, id);
  } catch (error) {
    console.warn("could not remember the viewer id", error);
  }
}

/**
 * The anonymous ID that lets the API count one viewer once per half hour:
 * generated on the first visit, then kept in storage. Storage may be missing
 * or blocked; the viewer then gets a fresh ID for this page load.
 */
export function getViewerId(storage: ViewerStorage | null, generate: () => string = () => crypto.randomUUID()): string {
  const existing = read(storage);
  if (existing) return existing;
  const id = generate();
  write(storage, id);
  return id;
}

/**
 * `getViewerId` against this browser's `localStorage`, which can itself
 * throw on access (sandboxed iframes, blocked site data).
 */
export function browserViewerId(openStorage: () => ViewerStorage = () => globalThis.localStorage): string {
  let storage: ViewerStorage | null = null;
  try {
    storage = openStorage();
  } catch (error) {
    console.warn("localStorage is not available", error);
  }
  return getViewerId(storage);
}

let pageId: string | null = null;

/**
 * A viewer ID that lives only as long as the page: nothing is stored, so `disable-viewer-id`
 * players count views without keeping anything in the viewer's browser. Every player on the page
 * shares it, so the page still counts one viewer once.
 */
export function pageViewerId(generate: () => string = () => crypto.randomUUID()): string {
  pageId ??= generate();
  return pageId;
}
