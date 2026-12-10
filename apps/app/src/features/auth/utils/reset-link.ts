/** The query the app's reset page receives from the emailed link (`?token=…`, or `?error=INVALID_TOKEN`). */
export interface ResetLinkQuery {
  token?: string | undefined;
  error?: string | undefined;
}

export type ResetLinkState = { status: "ready"; token: string } | { status: "invalid" };

export function resetLinkState({ token, error }: ResetLinkQuery): ResetLinkState {
  if (error || !token) return { status: "invalid" };
  return { status: "ready", token };
}

/** Where the server sends people after they open the emailed link (it appends the token). */
export function resetPasswordUrl(appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}/reset-password`;
}
