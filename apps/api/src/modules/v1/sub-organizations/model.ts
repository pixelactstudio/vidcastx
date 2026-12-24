import { t } from "elysia";

export const ChildOrganizationResponse = t.Object({
  id: t.String(),
  name: t.String(),
  slug: t.String(),
  logo: t.Nullable(t.String()),
  suspended: t.Boolean(),
  memberCount: t.Number({
    description: "People who belong to the child itself; the parent's owners and admins come on top",
  }),
  videoCount: t.Number(),
  storageBytes: t.Nullable(t.Number({ description: "The latest hourly storage measurement; null before the first" })),
  createdAt: t.Date(),
});

export const ChildOrganizationListResponse = t.Object({ organizations: t.Array(ChildOrganizationResponse) });

const Name = t.String({ minLength: 1, maxLength: 100 });
const Slug = t.String({ minLength: 2, maxLength: 60, pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" });

export const CreateChildOrganizationBody = t.Object({ name: Name, slug: Slug });

export const UpdateChildOrganizationBody = t.Object({ name: t.Optional(Name), slug: t.Optional(Slug) });

export const ChildOrganizationIdParam = t.Object({ id: t.String({ minLength: 1, maxLength: 100 }) });

export const DeletedChildResponse = t.Object({ status: t.Literal("deleted"), id: t.String() });

export const ErrorResponse = t.Object({ error: t.String() });
