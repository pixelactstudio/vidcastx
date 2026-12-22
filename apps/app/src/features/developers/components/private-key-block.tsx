import { Download01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { CodeBlock } from "#app/components/code-block";
import { CopyField } from "#app/components/copy-field";
import { downloadText } from "#app/features/developers/utils/download-text";

/** A new signing key: its ID, then the private half to copy or save as a file. */
export function PrivateKeyBlock({ keyId, privateKey }: { keyId: string; privateKey: string }) {
  return (
    <>
      <CopyField id="new-key-id" label="Key ID (kid)" value={keyId} />
      <CodeBlock header="Private key" code={privateKey} className="[&>div:last-child]:max-h-48">
        <pre aria-label="Private key" className="break-all whitespace-pre-wrap">
          {privateKey}
        </pre>
      </CodeBlock>
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => {
          downloadText(`${keyId}.pem`, privateKey);
        }}
      >
        <Download01 />
        Download .pem
      </Button>
    </>
  );
}
