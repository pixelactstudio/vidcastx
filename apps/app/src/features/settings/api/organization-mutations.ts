import { useMutation } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";

import { useActiveOrg } from "#app/features/organizations";
import { errorMessage, unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

/** Renames the organization or changes its slug; the shell shows the name, so the route data reloads. */
export function useUpdateOrganization() {
  const router = useRouter();
  const { id: organizationId } = useActiveOrg();
  return useMutation({
    mutationFn: async (data: { name: string; slug: string }) =>
      unwrapAuth(await auth.organization.update({ organizationId, data })),
    onSuccess: async () => {
      toast.success("Organization saved", { id: "organization-saved" });
      await router.invalidate();
    },
    onError: reportFailure("Could not save the organization"),
  });
}

/**
 * After leaving or deleting the active organization: switch to another one the user belongs to, or let the
 * app ask for a new one. A full load so no cached data of the old organization survives.
 */
async function moveOn(remaining: readonly { id: string }[]) {
  const next = remaining[0];
  if (next) unwrapAuth(await auth.organization.setActive({ organizationId: next.id }));
  window.location.assign(next ? "/home" : "/create-organization");
}

export function useLeaveOrganization() {
  const { id: organizationId, organizations } = useActiveOrg();
  return useMutation({
    mutationFn: async () => {
      unwrapAuth(await auth.organization.leave({ organizationId }));
      await moveOn(organizations.filter((organization) => organization.id !== organizationId));
    },
    // The API's reason is the useful part: the only owner cannot leave, say.
    onError: (error) => {
      console.error("Could not leave the organization", error);
      toast.error("Could not leave the organization", {
        description: errorMessage(error, "Try again."),
        duration: Infinity,
      });
    },
  });
}

/** Schedules the organization for deletion (owners only); the API keeps it for a grace period first. */
export function useDeleteOrganization() {
  const { id: organizationId, organizations } = useActiveOrg();
  return useMutation({
    mutationFn: async () => {
      unwrapAuth(await auth.organization.delete({ organizationId }));
      await moveOn(organizations.filter((organization) => organization.id !== organizationId));
    },
    onError: reportFailure("Could not delete the organization"),
  });
}
