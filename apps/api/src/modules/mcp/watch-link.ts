import { env } from "@server/env";

/** Where the web app lives: `APP_URL`, else the first trusted origin (the app's address). */
export function appUrl(): string {
  return env.APP_URL ?? env.TRUSTED_ORIGINS[0]?.replace(/\/+$/, "") ?? env.API_PUBLIC_URL;
}

export interface WatchLinkOptions {
  /** Second to start at; dropped when it is 0. */
  atSeconds: number;
  /** Playback token for a `signed` video. */
  token?: string | undefined;
}

/** The public watch page of a playback ID (`/v/:playbackId`), starting at `?t=` and unlocked by `?token=`. */
export function watchUrl(baseUrl: string, playbackId: string, options: WatchLinkOptions): string {
  const url = new URL(`${baseUrl}/v/${encodeURIComponent(playbackId)}`);
  const start = Math.floor(options.atSeconds);
  if (start > 0) url.searchParams.set("t", String(start));
  if (options.token) url.searchParams.set("token", options.token);
  return url.toString();
}
