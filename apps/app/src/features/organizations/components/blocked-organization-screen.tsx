import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ShieldTick, SlashCircle01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { useSignOut } from "#app/features/auth";
import { OrganizationPicker } from "#app/features/organizations/components/organization-picker";

export type BlockReason = "two_factor_required" | "org_suspended";

const COPY = {
  two_factor_required: {
    icon: ShieldTick,
    title: "Two-factor sign-in is required",
    description: (name: string) =>
      `${name} asks everyone to sign in with a second step. Turn on two-factor authentication for your account to continue.`,
  },
  org_suspended: {
    icon: SlashCircle01,
    title: "Organization suspended",
    description: (name: string) =>
      `The server’s administrator suspended ${name}. Nobody can use it, and its videos do not play. Contact them to lift it.`,
  },
};

interface BlockedOrganizationScreenProps {
  reason: BlockReason;
  organizationName: string;
  /** The user's other organizations, to switch to one that works. */
  others: OrganizationSummary[];
}

/** Shown instead of the app when the active organization cannot be used (DATA-09, DATA-20). */
export function BlockedOrganizationScreen({ reason, organizationName, others }: BlockedOrganizationScreenProps) {
  const leave = useSignOut();
  const [signingOut, setSigningOut] = useState(false);
  const copy = COPY[reason];

  async function signOut() {
    setSigningOut(true);
    await leave();
    setSigningOut(false);
  }

  return (
    <SignedOutPage
      icon={copy.icon}
      title={copy.title}
      description={copy.description(organizationName)}
      foot={
        <button
          type="button"
          className={cn(TEXT_LINK, "disabled:opacity-50")}
          disabled={signingOut}
          onClick={() => {
            void signOut();
          }}
        >
          Sign out
        </button>
      }
    >
      {reason === "two_factor_required" ? (
        <Link to="/two-factor-setup" className={cn(buttonVariants({ size: "lg" }))}>
          Set up two-factor authentication
        </Link>
      ) : null}
      {others.length > 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-sm">Or open another organization:</p>
          <OrganizationPicker organizations={others} />
        </div>
      ) : (
        <Link to="/create-organization" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
          Create an organization
        </Link>
      )}
    </SignedOutPage>
  );
}
