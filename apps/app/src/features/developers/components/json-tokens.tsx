import type { JsonToken } from "#app/features/developers/utils/json-tokens";

const COLOURS: Record<JsonToken["kind"], string | undefined> = {
  key: "text-code-key",
  string: "text-code-string",
  literal: undefined,
  plain: undefined,
};

export function JsonTokens({ tokens }: { tokens: readonly JsonToken[] }) {
  return tokens.map((token, index) => (
    <span key={index} className={COLOURS[token.kind]}>
      {token.text}
    </span>
  ));
}
