import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { Download, Eye, EyeOff, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@vidcastx/ui/components/alert-dialog";
import { Button } from "@vidcastx/ui/components/button";
import { Label } from "@vidcastx/ui/components/label";

import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { downloadText } from "#app/features/developers/utils/download-text";

interface SecretDialogProps {
  open: boolean;
  icon: LucideIcon;
  title: string;
  description: string;
  /** What to do with the secret, now that it will not be shown again. */
  warning: string;
  /** The secret itself: a `SecretField` or a `PrivateKeyBlock`. */
  children: ReactNode;
  onClose: () => void;
}

/**
 * Reveals a secret exactly once. It can only be dismissed with the button, so
 * a stray click outside never loses a secret that cannot be shown again.
 */
export function SecretDialog({ open, icon: Icon, title, description, warning, children, onClose }: SecretDialogProps) {
  return (
    <AlertDialog open={open}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto data-[size=default]:sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-brand-subtle text-brand-secondary size-10 rounded-full">
            <Icon className="size-5" />
          </AlertDialogMedia>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex min-w-0 flex-col gap-3">{children}</div>
        <Alert variant="warning">
          <TriangleAlert />
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>I have saved it</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A one-line secret, which can be hidden from onlookers and copied. */
export function SecretField({ label, value }: { label: string; value: string }) {
  const [hidden, setHidden] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="new-secret">{label}</Label>
      <div className="border-input bg-secondary focus-within:border-ring focus-within:ring-ring/20 flex items-center gap-1 rounded-md border py-0.5 pr-0.5 pl-3 focus-within:ring-4">
        <input
          id="new-secret"
          type={hidden ? "password" : "text"}
          readOnly
          value={value}
          className="text-foreground min-w-0 flex-1 bg-transparent font-mono text-sm outline-none"
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-quaternary"
          aria-label={hidden ? "Show" : "Hide"}
          onClick={() => {
            setHidden((current) => !current);
          }}
        >
          {hidden ? <Eye /> : <EyeOff />}
        </Button>
        <CopyButton value={value} iconOnly />
      </div>
    </div>
  );
}

/** A new signing key: its ID, then the private half to copy or save as a file. */
export function PrivateKeyBlock({ keyId, privateKey }: { keyId: string; privateKey: string }) {
  return (
    <>
      <CopyField id="new-key-id" label="Key ID (kid)" value={keyId} />
      <pre
        aria-label="Private key"
        className="bg-code text-code-foreground border-code-border max-h-48 overflow-auto rounded-lg border p-3 font-mono text-xs break-all whitespace-pre-wrap"
      >
        {privateKey}
      </pre>
      <div className="flex flex-wrap gap-2">
        <CopyButton value={privateKey} label="Copy key" />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            downloadText(`${keyId}.pem`, privateKey);
          }}
        >
          <Download />
          Download .pem
        </Button>
      </div>
    </>
  );
}
