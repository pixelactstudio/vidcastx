import { useState } from "react";

import { Button } from "@vidcastx/ui/components/button";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { Notice } from "#app/components/notice";
import { SettingRow } from "#app/components/setting-row";
import { SettingsSection } from "#app/components/settings-section";
import { useActiveOrg } from "#app/features/organizations";
import { useUpdateRetention } from "#app/features/settings/api/retention";
import { formatDate } from "#app/lib/format";

const RESTORABLE = "Videos can still be moved to the trash and restored.";

/** The hold on everything: anyone who manages may place it, only an owner may lift it. */
export function LegalHoldSection({ held, since }: { held: boolean; since: Date | string | null }) {
  const { id: orgId, name, role } = useActiveOrg();
  const update = useUpdateRetention(orgId);
  const [asking, setAsking] = useState(false);
  const isOwner = role === "owner";
  const title = since ? `Everything has been on hold since ${formatDate(since)}` : "Everything is on hold";

  return (
    <SettingsSection
      title="Legal hold"
      description="While it is on, nothing in the organization is deleted for good: not by the trash, not by retention, not by a person."
    >
      {held && !isOwner ? (
        <Notice kind="warning" title={title}>
          Only an owner can lift it. {RESTORABLE}
        </Notice>
      ) : (
        <SettingRow
          title={held ? title : "Hold everything"}
          description={RESTORABLE}
          className="max-md:flex-col max-md:gap-3"
        >
          <Button
            variant="outline"
            onClick={() => {
              setAsking(true);
            }}
          >
            {held ? "Lift hold" : "Place hold"}
          </Button>
        </SettingRow>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        destructive={held}
        title={held ? "Lift the hold on everything?" : `Hold everything in ${name}?`}
        description={
          held
            ? "Videos whose time in the trash is over are deleted for good at the next purge, within the hour."
            : "Nothing can be deleted for good until an owner lifts the hold. The organization cannot be deleted either."
        }
        confirmLabel={held ? "Lift hold" : "Place hold"}
        pending={update.isPending}
        onConfirm={() => {
          update.mutate(
            { legalHold: !held },
            {
              onSuccess: () => {
                setAsking(false);
              },
            },
          );
        }}
      />
    </SettingsSection>
  );
}
