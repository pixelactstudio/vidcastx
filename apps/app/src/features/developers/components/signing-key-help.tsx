import { AlertTriangle, Link01, Lock01 } from "@untitledui/icons";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import { JsonCode, JsonTokens } from "#app/features/developers/components/json-code";
import { jsonTokens } from "#app/features/developers/utils/json-tokens";

const NOTES = [
  { icon: Lock01, text: "The private key is shown once, when you create it. Vidcastx only keeps the public half." },
  { icon: AlertTriangle, text: "Anyone with the key can play every private video of this organization." },
  { icon: Link01, text: "Signed links from the video page use the same tokens; you don't need a key for them." },
] as const;

/** What the server signs: the header names the key, the payload one video's playback ID. */
export function PlaybackTokenCard({ keyId }: { keyId: string | undefined }) {
  const header = JSON.stringify({ alg: "RS256", kid: keyId ?? "skey_…" });
  const payload = JSON.stringify({ sub: "pb_…", aud: "playback", exp: 1_767_052_800 }, null, 2);
  return (
    <Card>
      <CardHeader>
        <CardTitle>A playback token</CardTitle>
        <CardDescription>RS256 JWT, signed on your server with the private key.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <JsonCode>
          <span className="text-code-foreground/60">{"// header\n"}</span>
          <JsonTokens tokens={jsonTokens(header)} />
          <span className="text-code-foreground/60">{"\n\n// payload\n"}</span>
          <JsonTokens tokens={jsonTokens(payload)} />
        </JsonCode>
        <p className="text-muted-foreground text-sm">Append it to any playback URL as ?token=…</p>
      </CardContent>
    </Card>
  );
}

export function PrivateKeyNotes() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Keep the private key private</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-3">
          {NOTES.map(({ icon: Icon, text }) => (
            <li key={text} className="bg-secondary text-muted-foreground flex gap-3 rounded-lg border p-3 text-sm">
              <Icon className="text-quaternary mt-0.5 size-4 shrink-0" aria-hidden />
              {text}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
