import type { PlaybackLoad, PlaybackPageSettings } from "#app/features/watch/api/playback.functions";
import type { MemberCheck } from "#app/features/watch/utils/playback-load";
import { failureForStatus } from "#app/features/watch/utils/playback-load";
import { forwardedHeaders } from "#app/lib/auth-fetch.server";
import { serverPublicApi } from "#app/lib/public-api.server";

/** The playback metadata with a token; never throws for an unplayable video. */
export async function fetchPlayback(playbackId: string, token: string | undefined): Promise<PlaybackLoad> {
  try {
    const response = await serverPublicApi().api.v1.playback({ playbackId }).get({ query: { token } });
    if (response.data) return { ok: true, playback: response.data };
    const status: unknown = response.error.status;
    if (status !== 404 && status !== 401 && status !== 403 && status !== 409) {
      console.error(`playback metadata for ${playbackId} answered ${String(status)}`);
    }
    return { ok: false, failure: failureForStatus(status, response.error.value) };
  } catch (error) {
    console.error(`could not reach the API for the playback of ${playbackId}`, error);
    return { ok: false, failure: "unavailable" };
  }
}

/** The page settings: `missing` when there is no such video, null when they could not be read. */
export async function fetchSettings(playbackId: string): Promise<PlaybackPageSettings | null | "missing"> {
  try {
    const response = await serverPublicApi().api.v1.playback({ playbackId }).page.get();
    if (response.data) return response.data;
    const status: unknown = response.error.status;
    if (status === 404) return "missing";
    console.error(`page settings for ${playbackId} answered ${String(status)}`);
    return null;
  } catch (error) {
    console.error(`could not reach the API for the page settings of ${playbackId}`, error);
    return null;
  }
}

/**
 * A playback token for the viewer of a members-only video, asked for with their session cookie.
 * Never leaves the server except as the token the page plays with.
 */
export async function fetchMemberToken(playbackId: string): Promise<{ token: string } | { check: MemberCheck } | null> {
  const headers = forwardedHeaders();
  if (!headers.cookie && !headers.authorization) return { check: "signed-out" };
  try {
    const response = await serverPublicApi()
      .api.v1.playback({ playbackId })
      ["member-token"].post(undefined, { headers });
    if (response.data) return { token: response.data.token };
    const status: unknown = response.error.status;
    if (status === 401) return { check: "signed-out" };
    if (status === 403) return { check: "not-member" };
    console.error(`member token for ${playbackId} answered ${String(status)}`);
    return null;
  } catch (error) {
    console.error(`could not reach the API for the member token of ${playbackId}`, error);
    return null;
  }
}
