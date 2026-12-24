import { LinkExternal01 } from "@untitledui/icons";

import { CodeBlock } from "#app/components/code-block";
import { Section } from "#app/components/section";
import { env } from "#app/env";
import { JsonTokens } from "#app/features/developers/components/json-tokens";
import { apiReferenceUrl, SIGNED_PLAYBACK_PATH } from "#app/features/developers/utils/docs-url";
import { jsonTokens } from "#app/features/developers/utils/json-tokens";

/** What the server signs: the header names the key, the payload one video's playback ID. */
export function PlaybackTokenExample({ keyId }: { keyId: string | undefined }) {
  const header = JSON.stringify({ alg: "RS256", kid: keyId ?? "skey_…" });
  const payload = JSON.stringify({ sub: "pb_…", aud: "playback", exp: 1_767_052_800 }, null, 2);
  const token = `// header\n${header}\n\n// payload\n${payload}`;
  const guide = apiReferenceUrl(env.VITE_DOCS_URL, SIGNED_PLAYBACK_PATH);
  return (
    <Section
      title="A playback token"
      description="An RS256 JWT, appended to any playback URL as ?token=…. Signed links from a video’s page need no key."
      className="max-w-140"
    >
      <CodeBlock header="Token" code={token}>
        <pre className="break-all whitespace-pre-wrap">
          <span className="text-muted-foreground">{"// header\n"}</span>
          <JsonTokens tokens={jsonTokens(header)} />
          <span className="text-muted-foreground">{"\n\n// payload\n"}</span>
          <JsonTokens tokens={jsonTokens(payload)} />
        </pre>
      </CodeBlock>
      {guide ? (
        <a
          href={guide}
          target="_blank"
          rel="noreferrer"
          className="text-brand-secondary inline-flex items-center gap-1 self-start text-sm font-semibold hover:underline"
        >
          Signed playback guide
          <LinkExternal01 className="size-4" aria-hidden />
        </a>
      ) : null}
    </Section>
  );
}
