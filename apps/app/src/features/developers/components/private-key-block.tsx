import { Download01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Label } from "@vidcastx/ui/components/label";

import { CodeBlock } from "#app/components/code-block";
import { CopyField } from "#app/components/copy-field";
import { downloadText } from "#app/features/developers/utils/download-text";

/** A new signing key: the private half to copy or save as a file, then the ID that names it in a token. */
export function PrivateKeyBlock({ keyId, privateKey }: { keyId: string; privateKey: string }) {
  return (
    <>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label>Private key</Label>
        <CodeBlock header="PEM, PKCS #8" code={privateKey} className="[&>div:last-child]:max-h-54">
          <pre aria-label="Private key" className="break-all whitespace-pre-wrap">
            {privateKey}
          </pre>
        </CodeBlock>
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="self-start"
          onClick={() => {
            downloadText(`${keyId}.pem`, privateKey);
          }}
        >
          <Download01 />
          Download .pem
        </Button>
      </div>
      <CopyField
        id="new-key-id"
        label="Key ID"
        value={keyId}
        description="Put it in the kid header of every token. You can copy it from the list later."
      />
    </>
  );
}
