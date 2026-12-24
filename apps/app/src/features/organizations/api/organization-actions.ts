import type { CreateOrganizationValues } from "#app/features/organizations/validator/organization-schema";
import { uniqueSlug } from "#app/features/organizations/utils/slug";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";

export type OrganizationResult = { ok: true } | { ok: false; message: string; code: string | null };

async function run(
  action: () => Promise<{ error: { message?: string | undefined; code?: string | undefined } | null }>,
  fallback: string,
): Promise<OrganizationResult> {
  try {
    const { error } = await action();
    if (error) return { ok: false, message: error.message ?? fallback, code: error.code ?? null };
    return { ok: true };
  } catch (error) {
    console.error(fallback, error);
    return { ok: false, message: errorMessage(error, fallback), code: null };
  }
}

/** Creates an organization and makes it the active one. */
export function createOrganization({ name, slug }: CreateOrganizationValues): Promise<OrganizationResult> {
  return run(
    () => auth.organization.create({ name, slug: slug || uniqueSlug(name) }),
    "Could not create the organization",
  );
}

/**
 * Makes another organization the active one. Through the API rather than Better Auth, so a child
 * organization opened through its parent works too (MKT-21).
 */
export async function switchOrganization(organizationId: string): Promise<OrganizationResult> {
  const fallback = "Could not switch organization";
  try {
    unwrap(await api.api.v1.me["active-organization"].put({ organizationId }));
    return { ok: true };
  } catch (error) {
    console.error(fallback, error);
    return { ok: false, message: errorMessage(error, fallback), code: null };
  }
}
