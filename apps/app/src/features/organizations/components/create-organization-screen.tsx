import { Link } from "@tanstack/react-router";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { AUTH_LINK, AuthLayout } from "#app/features/auth";
import { CreateOrganizationForm } from "#app/features/organizations/components/create-organization-form";
import { OrganizationPicker } from "#app/features/organizations/components/organization-picker";

interface CreateOrganizationScreenProps {
  organizations: OrganizationSummary[];
  /** True when the user is already inside an organization and can go back. */
  canGoBack: boolean;
}

export function CreateOrganizationScreen({ organizations, canGoBack }: CreateOrganizationScreenProps) {
  const hasOrganizations = organizations.length > 0;

  return (
    <AuthLayout
      title={hasOrganizations ? "Choose an organization" : "Create your organization"}
      description={
        hasOrganizations
          ? "Pick the organization to work in, or create a new one."
          : "Videos, members, API keys and webhooks all belong to an organization. You can create more later."
      }
      footer={
        canGoBack ? (
          <Link to="/library" className={AUTH_LINK}>
            Back to the library
          </Link>
        ) : (
          "Joining a team instead? Open the invitation in your email, or ask an admin to add you."
        )
      }
    >
      {hasOrganizations ? <OrganizationPicker organizations={organizations} /> : null}
      <CreateOrganizationForm />
    </AuthLayout>
  );
}
