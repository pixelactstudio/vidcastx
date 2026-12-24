export type MarkupKind = "plain" | "tag" | "attribute" | "string";

export interface MarkupToken {
  kind: MarkupKind;
  text: string;
}

const TOKEN = /("[^"]*")|(<\/?[A-Za-z][\w.-]*|\/?>)|([A-Za-z][\w-]*(?==))/g;

/** Splits HTML or JSX into the parts a code block colors. Joining the texts gives the code back. */
export function highlightMarkup(code: string): MarkupToken[] {
  const tokens: MarkupToken[] = [];
  let from = 0;
  for (const match of code.matchAll(TOKEN)) {
    if (match.index > from) tokens.push({ kind: "plain", text: code.slice(from, match.index) });
    const kind = match[1] === undefined ? (match[2] === undefined ? "attribute" : "tag") : "string";
    tokens.push({ kind, text: match[0] });
    from = match.index + match[0].length;
  }
  if (from < code.length) tokens.push({ kind: "plain", text: code.slice(from) });
  return tokens;
}
