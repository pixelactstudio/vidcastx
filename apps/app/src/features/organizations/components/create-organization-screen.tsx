import { Link } from "@tanstack/react-router";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { OrDivider, SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { SignedInAs } from "#app/features/auth";
import { CreateOrganizationForm } from "#app/features/organizations/components/create-organization-form";
import { OrganizationPicker } from "#app/features/organizations/components/organization-picker";

interface CreateOrganizationScreenProps {
  organizations: OrganizationSummary[];
  /** True when the user is already inside an organization and can go back. */
  canGoBack: boolean;
  /** The signed-in address. */
  email: string;
}

export function CreateOrganizationScreen({ organizations, canGoBack, email }: CreateOrganizationScreenProps) {
  const hasOrganizations = organizations.length > 0;

  return (
    <SignedOutPage
      title={hasOrganizations ? "Choose an organization" : "Create your organization"}
      description={
        hasOrganizations
          ? "Pick the organization to work in, or create a new one."
          : "Videos, API keys and members live in an organization."
      }
      foot={
        canGoBack ? (
          <Link to="/library" className={TEXT_LINK}>
            Back to the library
          </Link>
        ) : (
          <SignedInAs email={email} />
        )
      }
    >
      {hasOrganizations ? (
        <>
          <OrganizationPicker organizations={organizations} />
          <OrDivider />
        </>
      ) : null}
      <CreateOrganizationForm secondary={hasOrganizations} />
    </SignedOutPage>
  );
}
