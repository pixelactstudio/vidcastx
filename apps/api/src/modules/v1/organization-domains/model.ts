import { t } from "elysia";

const AutoJoinRole = t.Union([t.Literal("member"), t.Literal("viewer")], {
  description: "The role people join with when they sign up with a verified address at this domain",
});

export const OrganizationDomainResponse = t.Object({
  id: t.String(),
  domain: t.String(),
  verified: t.Boolean(),
  verifiedAt: t.Nullable(t.Date()),
  autoJoinRole: AutoJoinRole,
  verificationRecord: t.Object(
    { type: t.Literal("TXT"), name: t.String(), value: t.String() },
    { description: "The DNS record that proves the organization controls the domain" },
  ),
  createdAt: t.Date(),
});

export const OrganizationDomainListResponse = t.Object({ domains: t.Array(OrganizationDomainResponse) });

export const AddOrganizationDomainBody = t.Object({
  domain: t.String({ minLength: 3, maxLength: 253, description: "Such as `example.com`" }),
  autoJoinRole: t.Optional(AutoJoinRole),
});

export const UpdateOrganizationDomainBody = t.Object({ autoJoinRole: AutoJoinRole });

export const OrganizationDomainIdParam = t.Object({ id: t.String({ pattern: "^dom_" }) });

export const DeletedDomainResponse = t.Object({ status: t.Literal("deleted"), id: t.String() });

export const ErrorResponse = t.Object({ error: t.String() });
