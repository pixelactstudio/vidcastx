import type { InfiniteData } from "@tanstack/react-query";

/**
 * Optimistic edits of cached folder listings (WEB-36): the library shows a pin, a move or a visibility
 * change at once, and the mutation rolls the listing back if the API refuses. Structural types, so the
 * videos feature can update listings the library feature owns.
 */

interface ListedVideo {
  id: string;
  pinned: boolean;
  visibility: "private" | "public";
  folderId: string | null;
}

interface BrowseListing<V extends ListedVideo> {
  folder: { id: string } | null;
  videos: V[];
  pinnedVideos: V[];
}

export interface ListedVideoPatch {
  pinned?: boolean;
  visibility?: "private" | "public";
  folderId?: string | null;
}

/** The loaded pages of a listing with one video's patch applied; a page without the video stays the same object. */
export function patchListedVideo<B extends BrowseListing<ListedVideo>, P>(
  listing: InfiniteData<B, P>,
  videoId: string,
  patch: ListedVideoPatch,
): InfiniteData<B, P> {
  return { ...listing, pages: listing.pages.map((page) => patchPage(page, videoId, patch)) };
}

function patchPage<V extends ListedVideo, B extends BrowseListing<V>>(
  listing: B,
  videoId: string,
  patch: ListedVideoPatch,
): B {
  const current = [...listing.pinnedVideos, ...listing.videos].find((video) => video.id === videoId);
  if (!current) return listing;
  const next: V = { ...current, ...patch };
  const others = (videos: V[]) => videos.filter((video) => video.id !== videoId);
  // Moved to another folder: it leaves this listing; the destination refetches.
  if (next.folderId !== (listing.folder?.id ?? null)) {
    return { ...listing, videos: others(listing.videos), pinnedVideos: others(listing.pinnedVideos) };
  }
  if (next.pinned === current.pinned) {
    const replace = (videos: V[]) => videos.map((video) => (video.id === videoId ? next : video));
    return { ...listing, videos: replace(listing.videos), pinnedVideos: replace(listing.pinnedVideos) };
  }
  return next.pinned
    ? { ...listing, videos: others(listing.videos), pinnedVideos: [next, ...others(listing.pinnedVideos)] }
    : { ...listing, videos: [next, ...others(listing.videos)], pinnedVideos: others(listing.pinnedVideos) };
}
