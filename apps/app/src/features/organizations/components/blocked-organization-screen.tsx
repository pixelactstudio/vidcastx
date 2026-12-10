import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { buttonVariants, Button } from "@vidcastx/ui/components/button";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { AuthLayout, signOut } from "#app/features/auth";
import { OrganizationPicker } from "#app/features/organizations/components/organization-picker";

export type BlockReason = "two_factor_required" | "org_suspended";

const COPY: Record<BlockReason, { title: string; description: string }> = {
  two_factor_required: {
    title: "Two-factor authentication required",
    description:
      "This organization asks everyone to sign in with a second step. Turn on two-factor authentication for your account to continue.",
  },
  org_suspended: {
    title: "Organization suspended",
    description:
      "The server's administrator suspended this organization: nobody can use it and its videos do not play. Contact them to lift it.",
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
      toast.error(result.message);
      return;
    }
    await router.invalidate();
    router.history.push("/sign-in");
  }

  return (
    <AuthLayout
      title={copy.title}
      description={`${organizationName}: ${copy.description}`}
      footer={
        <Button
          variant="ghost"
          size="sm"
          disabled={signingOut}
          onClick={() => {
            void leave();
          }}
        >
          <LogOut />
          Sign out
        </Button>
      }
    >
      {reason === "two_factor_required" ? (
        <Link to="/two-factor-setup" className={buttonVariants()}>
          <ShieldCheck />
          Set up two-factor authentication
        </Link>
      ) : null}
      {others.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-xs">Or open another organization:</p>
          <OrganizationPicker organizations={others} />
        </div>
      ) : (
        <Link to="/create-organization" className={buttonVariants({ variant: "outline" })}>
          Create an organization
        </Link>
      )}
    </AuthLayout>
  );
}
