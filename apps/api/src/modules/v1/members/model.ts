import { t } from "elysia";

const Role = t.Union([t.Literal("owner"), t.Literal("admin"), t.Literal("member"), t.Literal("viewer")]);

export const MemberListQuery = t.Object({
  q: t.Optional(t.String({ minLength: 1, maxLength: 200, description: "Text in the name or email address" })),
  role: t.Optional(Role),
  sort: t.Optional(
    t.Union([t.Literal("role"), t.Literal("name"), t.Literal("joined")], {
      description: "`role` by default (owners, admins, members, viewers, then by name); `joined`: newest first",
    }),
  ),
  page: t.Optional(t.Numeric({ minimum: 1, default: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 25 })),
});

export const MemberListResponse = t.Object({
  page: t.Integer(),
  limit: t.Integer(),
  total: t.Integer({ minimum: 0, description: "Members that match" }),
  organizationTotal: t.Integer({ minimum: 0, description: "Every member of the organization" }),
  members: t.Array(
    t.Object({
      id: t.String({ description: "The membership's ID, which role changes and removal take" }),
      userId: t.String(),
      name: t.String(),
      email: t.String(),
      image: t.Nullable(t.String()),
      role: t.String({ description: "`owner`, `admin`, `member` or `viewer`" }),
      joinedAt: t.Date(),
      twoFactorEnabled: t.Nullable(t.Boolean({ description: "Null unless you are an owner or admin" })),
      folderRestricted: t.Nullable(
        t.Boolean({ description: "Limited to `folders`. Null unless you are an owner or admin" }),
      ),
      folders: t.Array(t.Object({ id: t.String(), name: t.String() }), {
        description: "The folders a restricted person sees; none of them left means they see nothing",
      }),
    }),
  ),
});

export const ErrorResponse = t.Object({ error: t.String() });
