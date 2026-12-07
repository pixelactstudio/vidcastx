/** Why a public page has nothing to play. */
export type PlaybackFailure = "not-found" | "needs-token" | "bad-token" | "unavailable";

/**
 * What the playback API's status means for the viewer. 404 covers unknown,
 * trashed and not-yet-ready videos alike: the API does not tell them apart.
 */
export function failureForStatus(status: unknown): PlaybackFailure {
  switch (status) {
    case 404: {
      return "not-found";
    }
    case 401: {
      return "needs-token";
    }
    case 403: {
      return "bad-token";
    }
    default: {
      return "unavailable";
    }
  }
}

export const FAILURE_COPY: Record<PlaybackFailure, { title: string; description: string }> = {
  "not-found": {
    title: "Video not found",
    description: "It may have been removed, or it is still being processed. Try again in a moment.",
  },
  "needs-token": {
    title: "This video is private",
    description: "Ask the person who shared it for a link that includes access.",
  },
  "bad-token": {
    title: "This link has expired",
    description: "Ask the person who shared it for a new link.",
  },
  unavailable: {
    title: "Could not load the video",
    description: "Something went wrong on our side. Try again in a moment.",
  },
};
