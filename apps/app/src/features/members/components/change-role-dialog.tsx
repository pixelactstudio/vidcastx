import type { MemberRow } from "#app/features/members/api/member-queries";
import type { OrgRole } from "#app/lib/permissions";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@vidcastx/ui/components/dialog";

import { RadioCards } from "#app/components/radio-cards";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "#app/features/members/utils/role-labels";

/** The role of one person, for the phone list; picking one saves it. */
export function ChangeRoleDialog({
  member,
  roles,
  onChange,
  onClose,
}: {
  member: MemberRow | null;
  roles: readonly OrgRole[];
  onChange: (member: MemberRow, role: OrgRole) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={member !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="sm">
        {member ? (
          <>
            <DialogHeader>
              <DialogTitle>Role of {member.name}</DialogTitle>
            </DialogHeader>
            <RadioCards
              id="change-role"
              label="Role"
              hideLabel
              value={roles.find((role) => role === member.role) ?? "member"}
              options={roles.map((role) => ({
                value: role,
                label: ROLE_LABELS[role],
                hint: ROLE_DESCRIPTIONS[role],
              }))}
              onChange={(role) => {
                onChange(member, role);
                onClose();
              }}
            />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
