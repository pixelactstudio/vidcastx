import { TriangleAlert } from "lucide-react";

import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@vidcastx/ui/components/alert-dialog";
import { Input } from "@vidcastx/ui/components/input";
import { Textarea } from "@vidcastx/ui/components/textarea";

import { CopyButton } from "#app/components/copy-button";

interface SecretDialogProps {
  /** The secret to show, or `null` while there is nothing to reveal (the dialog is closed). */
  secret: string | null;
  title: string;
  description: string;
  onClose: () => void;
  /** A secret of several lines, such as a PEM private key. */
  multiline?: boolean;
}

/**
 * Reveals a secret exactly once. It can only be dismissed with the button, so
 * a stray click outside never loses a secret that cannot be shown again.
 */
export function SecretDialog({ secret, title, description, onClose, multiline = false }: SecretDialogProps) {
  return (
    <AlertDialog open={secret !== null}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex gap-2">
          {multiline ? (
            <Textarea
              readOnly
              aria-label="Secret"
              className="h-40 font-mono text-xs"
              value={secret ?? ""}
              onFocus={(event) => {
                event.currentTarget.select();
              }}
            />
          ) : (
            <Input
              readOnly
              aria-label="Secret"
              className="font-mono"
              value={secret ?? ""}
              onFocus={(event) => {
                event.currentTarget.select();
              }}
            />
          )}
          <CopyButton value={secret ?? ""} />
        </div>
        <Alert>
          <TriangleAlert />
          <AlertDescription>This is the only time the secret is shown. Store it somewhere safe now.</AlertDescription>
        </Alert>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>I have saved it</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
