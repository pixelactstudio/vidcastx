/** What a screen over the player says: a title and, at most, one sentence. */
export interface PlayerMessage {
  title: string;
  text?: string;
}

/** The message as one string, as the `error` event carries it. */
export function messageText({ title, text }: PlayerMessage): string {
  return text === undefined ? `${title}.` : `${title}. ${text}`;
}
