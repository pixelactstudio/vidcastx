import { t } from "elysia";

const Role = t.Union([t.Literal("viewer"), t.Literal("member"), t.Literal("admin"), t.Literal("owner")]);

export const MeOrganization = t.Object({
  id: t.String(),
  name: t.String(),
  slug: t.String(),
  logo: t.Nullable(t.String()),
  role: Role,
  viaParent: t.Boolean({ description: "The role comes from an owner or admin role in the parent organization" }),
  parent: t.Nullable(t.Object({ id: t.String(), name: t.String() })),
  suspended: t.Boolean(),
});

export const MeResponse = t.Object({
  user: t.Object({
    id: t.String(),
    name: t.String(),
    email: t.String(),
    emailVerified: t.Boolean(),
    twoFactorEnabled: t.Boolean(),
    instanceAdmin: t.Boolean({ description: "Named by INSTANCE_ADMIN_EMAILS: may open /admin" }),
  }),
  organization: t.Nullable(
    t.Composite([
      MeOrganization,
      t.Object({ folderLimited: t.Boolean({ description: "Limited to some folders of the library" }) }),
    ]),
  ),
  blocked: t.Nullable(
    t.Union(
      [
        t.Literal("no_active_org"),
        t.Literal("not_a_member"),
        t.Literal("org_deleted"),
        t.Literal("org_suspended"),
        t.Literal("two_factor_required"),
      ],
      { description: "Why the active organization cannot be used, or null" },
    ),
  ),
  organizations: t.Array(MeOrganization, {
    description: "Every organization the person can open: their own, and the children of those they own or run",
  }),
});

export const SetActiveOrganizationBody = t.Object({ organizationId: t.String({ minLength: 1, maxLength: 100 }) });

export const ErrorResponse = t.Object({ error: t.String() });
