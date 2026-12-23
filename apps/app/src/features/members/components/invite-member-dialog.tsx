import type { CreatedInvitation } from "#app/features/members/components/invitation-created";
import type { ComponentProps } from "react";
import { useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { InvitationCreated } from "#app/features/members/components/invitation-created";
import { InviteForm } from "#app/features/members/components/invite-form";

interface InviteMemberDialogProps extends Omit<ComponentProps<typeof InviteForm>, "onCreated"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationName: string;
  emailDelivery: "smtp" | "log";
}

/** The form, then the invitation's link. It starts empty again each time it opens. */
function InviteSteps({
  onOpenChange,
  organizationName,
  emailDelivery,
  ...form
}: Omit<InviteMemberDialogProps, "open">) {
  const [created, setCreated] = useState<CreatedInvitation | null>(null);
  if (created) {
    return (
      <InvitationCreated
        invitation={created}
        emailDelivery={emailDelivery}
        onAnother={() => {
          setCreated(null);
        }}
        onDone={() => {
          onOpenChange(false);
        }}
      />
    );
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Invite people</DialogTitle>
        <DialogDescription>
          They join<span className="max-md:hidden"> {organizationName}</span> once they accept the invitation.
        </DialogDescription>
      </DialogHeader>
      <InviteForm {...form} onCreated={setCreated} />
    </>
  );
}

export function InviteMemberDialog({ open, ...props }: InviteMemberDialogProps) {
  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <InviteSteps {...props} />
      </DialogContent>
    </Dialog>
  );
}
