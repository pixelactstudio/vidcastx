import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { useVerifyDomainForOrganization } from "#app/features/admin/api/admin-api";

/** Marks a domain as verified for an owner who cannot add the DNS record. */
export function VerifyButton({
  organizationId,
  domainId,
  domain,
}: {
  organizationId: string;
  domainId: string;
  domain: string;
}) {
  const verify = useVerifyDomainForOrganization();
  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={`Verify ${domain}`}
      disabled={verify.isPending}
      onClick={() => {
        verify.mutate({ organizationId, domainId });
      }}
    >
      {verify.isPending ? <Spinner /> : null}
      {verify.isPending ? "Verifying" : "Verify"}
    </Button>
  );
}
