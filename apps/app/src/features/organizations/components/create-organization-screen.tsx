import { Link } from "@tanstack/react-router";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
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
          : "Videos, API keys and members live in an organization."
      }
      footer={
        canGoBack ? (
          <Link to="/library" className="underline underline-offset-4">
            Back to the library
          </Link>
        ) : null
      }
    >
      {hasOrganizations ? <OrganizationPicker organizations={organizations} /> : null}
      <CreateOrganizationForm />
    </AuthLayout>
  );
}
