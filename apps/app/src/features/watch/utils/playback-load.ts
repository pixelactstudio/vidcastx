/** The shape of a playback ID; anything else cannot exist, so the page says "not found" without asking the API. */
export const PLAYBACK_ID_PATTERN = /^pb_[A-Za-z0-9]+$/;

export function isPlaybackId(value: string): boolean {
  return PLAYBACK_ID_PATTERN.test(value);
}

/**
 * Why a public page has nothing to play. `password`, `sign-in` and `members-only` are private videos
 * a viewer can still open: with the video's password, or by signing in as a member of its organization.
 */
export type PlaybackFailure =
  | "not-found"
  | "needs-token"
  | "bad-token"
  | "unavailable"
  | "password"
  | "sign-in"
  | "members-only";

/** The failures a viewer can get past: a password, or signing in as a member. */
export type GateFailure = Extract<PlaybackFailure, "password" | "sign-in">;

export function isGateFailure(failure: PlaybackFailure): failure is GateFailure {
  return failure === "password" || failure === "sign-in";
}

/** Who may watch a video, as its page settings say (`GET /v1/playback/:playbackId/page`). */
export type ViewerAccess = "public" | "token" | "password" | "members";

/** What a signed-in check for a members-only video came to, when the page asked for one. */
export type MemberCheck = "signed-out" | "not-member";

/**
 * The failure a private video's page shows. A missing or expired token on a password-protected video
 * asks for the password; on a members-only video it asks the viewer to sign in, or says the video is
 * for members only when they are signed in to another organization.
 */
export function gatedFailure(
  failure: PlaybackFailure,
  access: ViewerAccess | undefined,
  member: MemberCheck | undefined,
): PlaybackFailure {
  if (failure !== "needs-token" && failure !== "bad-token") return failure;
  if (access === "password") return "password";
  if (access === "members" && member === "signed-out") return "sign-in";
  if (access === "members" && member === "not-member") return "members-only";
  return failure;
}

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
    title: "This video isn’t available",
    description: "The link may be mistyped, the owner may have removed the video, or it is still being processed.",
  },
  "needs-token": {
    title: "This video needs a signed link",
    description: "Ask the site or person that shared it for a fresh link.",
  },
  "bad-token": {
    title: "This link has expired",
    description: "Links to videos work for a limited time. Ask whoever shared it for a fresh link.",
  },
  unavailable: {
    title: "Could not load the video",
    description: "Something went wrong on our side. Try again in a moment.",
  },
  password: {
    title: "This video is password protected",
    description: "Enter the password to watch it.",
  },
  "sign-in": {
    title: "Sign in to watch",
    description: "This video is for members of its organization.",
  },
  "members-only": {
    title: "This video is for members only",
    description: "Your account is not a member of the organization that owns it.",
  },
};
