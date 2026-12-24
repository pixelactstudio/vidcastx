import { t } from "elysia";

export const AdminListQuery = t.Object({
  search: t.Optional(t.String({ minLength: 1, maxLength: 200, description: "Part of a name, email or slug" })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 50 })),
  offset: t.Optional(t.Numeric({ minimum: 0, default: 0 })),
});

export const AdminUser = t.Object({
  id: t.String(),
  name: t.String(),
  email: t.String(),
  emailVerified: t.Boolean(),
  twoFactorEnabled: t.Boolean(),
  instanceAdmin: t.Boolean(),
  banned: t.Boolean({ description: "Suspended: cannot sign in" }),
  banReason: t.Nullable(t.String()),
  deletedAt: t.Nullable(t.Date({ description: "Scheduled for deletion" })),
  organizationCount: t.Number(),
  createdAt: t.Date(),
});

export const AdminUserListResponse = t.Object({ users: t.Array(AdminUser), total: t.Number() });

export const AdminOrganization = t.Object({
  id: t.String(),
  name: t.String(),
  slug: t.String(),
  parent: t.Nullable(t.Object({ id: t.String(), name: t.String() })),
  suspended: t.Boolean(),
  suspendedReason: t.Nullable(t.String()),
  deletedAt: t.Nullable(t.Date({ description: "Scheduled for deletion" })),
  memberCount: t.Number(),
  videoCount: t.Number(),
  storageBytes: t.Number({
    description: "Bytes of every file of its videos: originals, renditions, posters, captions",
  }),
  createdAt: t.Date(),
});

export const AdminOrganizationListResponse = t.Object({
  organizations: t.Array(AdminOrganization),
  total: t.Number(),
});

export const IdParam = t.Object({ id: t.String({ minLength: 1, maxLength: 100 }) });

export const DomainParams = t.Object({
  id: t.String({ minLength: 1, maxLength: 100 }),
  domainId: t.String({ pattern: "^dom_" }),
});

export const ReasonBody = t.Object({ reason: t.Optional(t.String({ maxLength: 500 })) });

export const AdminActionResponse = t.Object({ status: t.String(), id: t.String() });

export const ErrorResponse = t.Object({ error: t.String() });

export const AdminStats = t.Object({
  accounts: t.Number(),
  organizations: t.Number({ description: "Not counting the ones scheduled for deletion" }),
  videos: t.Number({ description: "Outside the trash" }),
  storageBytes: t.Number({ description: "Bytes of every video's files" }),
});

export const AdminDomainListResponse = t.Object({
  domains: t.Array(
    t.Object({
      id: t.String(),
      domain: t.String(),
      verified: t.Boolean(),
      createdAt: t.Date(),
      organization: t.Object({ id: t.String(), name: t.String() }),
    }),
  ),
  total: t.Number(),
});
