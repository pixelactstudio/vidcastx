import { useState } from "react";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { Notice } from "#app/components/notice";
import { errorMessage } from "#app/lib/api-error";

/** An action waiting for the administrator to confirm it. */
export interface PendingAction {
  title: string;
  description: string;
  confirmLabel: string;
  /** The heading over the reason when the server refuses, e.g. "Not deleted". */
  refused: string;
  run: () => Promise<unknown>;
}

function Question({ action, onClose }: { action: PendingAction; onClose: () => void }) {
  const [running, setRunning] = useState(false);
  const [reason, setReason] = useState<string | null>(null);

  async function confirm() {
    setRunning(true);
    setReason(null);
    try {
      await action.run();
      onClose();
    } catch (error) {
      // The mutation logged it; the dialog stays and says why.
      console.error("admin action failed", error);
      setReason(errorMessage(error, "The server did not answer."));
    } finally {
      setRunning(false);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={action.title}
      description={action.description}
      notice={
        reason ? (
          <Notice kind="error" title={action.refused}>
            {reason}
          </Notice>
        ) : null
      }
      confirmLabel={action.confirmLabel}
      destructive
      pending={running}
      onConfirm={() => {
        void confirm();
      }}
    />
  );
}

/** The question before something is taken away from an account or an organization. */
export function AdminConfirm({ action, onClose }: { action: PendingAction | null; onClose: () => void }) {
  return action ? <Question action={action} onClose={onClose} /> : null;
}
