export interface JsonToken {
  text: string;
  kind: "key" | "string" | "literal" | "plain";
}

/** A string (with the colon that makes it a key), a number, or a keyword. */
const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b/g;

/** Splits formatted JSON into the parts a code block colours. Joined, the parts are the input again. */
export function jsonTokens(json: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  let end = 0;
  for (const match of json.matchAll(TOKEN)) {
    const [whole, string, colon] = match;
    if (match.index > end) tokens.push({ text: json.slice(end, match.index), kind: "plain" });
    if (string === undefined) tokens.push({ text: whole, kind: "literal" });
    else {
      tokens.push({ text: string, kind: colon === undefined ? "string" : "key" });
      if (colon !== undefined) tokens.push({ text: colon, kind: "plain" });
    }
    end = match.index + whole.length;
  }
  if (end < json.length) tokens.push({ text: json.slice(end), kind: "plain" });
  return tokens;
}
