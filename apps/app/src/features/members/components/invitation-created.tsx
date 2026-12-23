import { Button } from "@vidcastx/ui/components/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@vidcastx/ui/components/dialog";

import { CopyField } from "#app/components/copy-field";
import { env } from "#app/env";
import { invitationLink } from "#app/features/members/utils/invitation";
import { formatDate } from "#app/lib/format";

export interface CreatedInvitation {
  id: string;
  email: string;
  expiresAt: Date | string;
}

/** The new invitation's link to copy, with what happened to the email. */
export function InvitationCreated({
  invitation,
  emailDelivery,
  onAnother,
  onDone,
}: {
  invitation: CreatedInvitation;
  /** `log`: the server has no SMTP, so the email reaches nobody and the link must be sent by hand. */
  emailDelivery: "smtp" | "log";
  onAnother: () => void;
  onDone: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Invitation created</DialogTitle>
        <DialogDescription>
          {emailDelivery === "log"
            ? `This server does not send email. Copy the link and send it to ${invitation.email} yourself.`
            : `We sent ${invitation.email} a link. You can send it too.`}
        </DialogDescription>
      </DialogHeader>
      <CopyField
        id="invitation-link"
        label="Link"
        value={invitationLink(env.VITE_APP_URL, invitation.id)}
        description={`Works once, until ${formatDate(invitation.expiresAt)}, for the person who signs in with that address.`}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onAnother}>
          Invite someone else
        </Button>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}
