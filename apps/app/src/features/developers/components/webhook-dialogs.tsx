import { useState } from "react";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Label } from "@vidcastx/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@vidcastx/ui/components/radio-group";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { DialogCancel } from "#app/components/dialog-parts";
import { SecretDialog } from "#app/components/secret-dialog";
import { useDeleteWebhook, useRotateWebhookSecret } from "#app/features/developers/api/webhook-mutations";
import { displayUrl } from "#app/features/developers/utils/endpoint";
import { formatWhen } from "#app/lib/format";

/** How long the old secret keeps signing beside the new one. The API takes at most 7 days. */
const OVERLAPS = [
  { seconds: 0, label: "Right away", hint: undefined },
  {
    seconds: 24 * 60 * 60,
    label: "After 24 hours",
    hint: "Until then deliveries carry both signatures, so none is rejected.",
  },
  { seconds: 7 * 24 * 60 * 60, label: "After 7 days", hint: undefined },
] as const;

const DEFAULT_OVERLAP = OVERLAPS[1].seconds;

/** A signing secret, shown this once: of a new endpoint, or after a rotation. */
export function SigningSecretDialog({
  secret,
  title,
  description,
  onClose,
}: {
  secret: string | null;
  title: string;
  description: string;
  onClose: () => void;
}) {
  return (
    <SecretDialog
      open={secret !== null}
      title={title}
      description={description}
      warningTitle="This is the only time the secret is shown"
      warning="Store it somewhere safe now."
      onClose={onClose}
    >
      <CopyField id="new-secret" label="Signing secret" value={secret ?? ""} />
    </SecretDialog>
  );
}

interface EndpointDialogProps {
  /** The endpoint asked about; null keeps the dialog closed. */
  endpoint: { id: string; url: string } | null;
  onClose: () => void;
}

/** Asks how long the old secret should live on, rotates, then shows the new one. */
export function RotateSecretDialog({ endpoint, onClose }: EndpointDialogProps) {
  const rotate = useRotateWebhookSecret();
  const [seconds, setSeconds] = useState<number>(DEFAULT_OVERLAP);
  const [rotated, setRotated] = useState<{ secret: string; until: Date | null } | null>(null);

  function close() {
    setSeconds(DEFAULT_OVERLAP);
    onClose();
  }

  return (
    <>
      <Dialog
        open={endpoint !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rotate the signing secret?</DialogTitle>
            <DialogDescription>
              You get a new secret for {endpoint ? displayUrl(endpoint.url) : ""}. Update your server with it.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <p id="overlap-label" className="text-secondary-foreground text-sm font-medium">
              The old secret stops working
            </p>
            <RadioGroup
              aria-labelledby="overlap-label"
              className="gap-3"
              value={seconds}
              onValueChange={(next) => {
                const overlap = OVERLAPS.find((entry) => entry.seconds === next);
                if (overlap) setSeconds(overlap.seconds);
              }}
            >
              {OVERLAPS.map((overlap) => (
                <Label key={overlap.seconds} className="flex cursor-pointer items-start gap-3">
                  <RadioGroupItem value={overlap.seconds} className="mt-0.5" />
                  <span className="flex flex-col">
                    <span className="text-foreground text-sm font-medium">{overlap.label}</span>
                    {overlap.hint ? (
                      <span className="text-muted-foreground text-sm font-normal">{overlap.hint}</span>
                    ) : null}
                  </span>
                </Label>
              ))}
            </RadioGroup>
          </div>
          <DialogFooter>
            <DialogCancel />
            <Button
              disabled={rotate.isPending}
              onClick={() => {
                if (!endpoint) return;
                rotate.mutate(
                  { webhookId: endpoint.id, expiresInSeconds: seconds },
                  {
                    onSuccess: (result) => {
                      close();
                      setRotated({ secret: result.secret, until: result.previousSecretExpiresAt });
                    },
                  },
                );
              }}
            >
              {rotate.isPending ? <Spinner /> : null}
              Rotate secret
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SigningSecretDialog
        secret={rotated?.secret ?? null}
        title="Your new signing secret"
        description={`Verify the signature of every delivery with this secret. ${
          rotated?.until ? `The old one works until ${formatWhen(rotated.until)}.` : "The old one no longer works."
        }`}
        onClose={() => {
          setRotated(null);
        }}
      />
    </>
  );
}

export function DeleteWebhookDialog({
  endpoint,
  onClose,
  onDeleted,
}: EndpointDialogProps & { onDeleted?: () => void }) {
  const remove = useDeleteWebhook();
  return (
    <ConfirmDialog
      open={endpoint !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Delete this webhook?"
      description={`Events stop being sent to ${endpoint ? displayUrl(endpoint.url) : ""}, and its delivery log is removed. This cannot be undone.`}
      confirmLabel="Delete webhook"
      destructive
      pending={remove.isPending}
      onConfirm={() => {
        if (!endpoint) return;
        remove.mutate(endpoint.id, {
          onSuccess: () => {
            onClose();
            onDeleted?.();
          },
        });
      }}
    />
  );
}
