import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { AlertTriangle, LogOut01, ShieldTick } from "@untitledui/icons";
import { toast } from "sonner";

import { buttonVariants, Button } from "@vidcastx/ui/components/button";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { AuthLayout, signOut } from "#app/features/auth";
import { OrganizationPicker } from "#app/features/organizations/components/organization-picker";

export type BlockReason = "two_factor_required" | "org_suspended";

const COPY: Record<BlockReason, { title: (name: string) => string; description: string }> = {
  two_factor_required: {
    title: (name) => `${name} asks for two-factor sign-in`,
    description:
      "Everyone in this organization confirms their sign-in with a code from an authenticator app. Turn it on for your account to continue.",
  },
  org_suspended: {
    title: (name) => `${name} is suspended`,
    description:
      "The administrator of this server suspended this organization. Its videos don’t play and nothing can be changed until it’s restored. Contact them to lift it.",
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
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const copy = COPY[reason];

  async function leave() {
    setSigningOut(true);
    const result = await signOut();
    setSigningOut(false);
    if (!result.ok) {
      toast.error(result.message, { duration: Infinity });
      return;
    }
    await router.invalidate();
    router.history.push("/sign-in");
  }

  return (
    <AuthLayout
      icon={reason === "two_factor_required" ? ShieldTick : AlertTriangle}
      title={copy.title(organizationName)}
      description={copy.description}
      footer={
        <Button
          variant="ghost"
          size="sm"
          disabled={signingOut}
          onClick={() => {
            void leave();
          }}
        >
          <LogOut01 />
          Sign out
        </Button>
      }
    >
      {reason === "two_factor_required" ? (
        <Link to="/two-factor-setup" className={buttonVariants({ size: "lg" })}>
          <ShieldTick />
          Set up two-factor authentication
        </Link>
      ) : null}
      {others.length > 0 ? (
        <div className="flex flex-col gap-1 rounded-xl border p-3">
          <p className="text-quaternary px-2 text-xs font-medium">Switch to another organization</p>
          <OrganizationPicker organizations={others} />
        </div>
      ) : (
        <Link to="/create-organization" className={buttonVariants({ variant: "outline", size: "lg" })}>
          Create an organization
        </Link>
      )}
    </AuthLayout>
  );
}
