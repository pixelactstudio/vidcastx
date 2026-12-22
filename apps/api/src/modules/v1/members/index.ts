import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { ErrorResponse, MemberListQuery, MemberListResponse } from "./model";
import { listMembers } from "./service";

/** The organization's people, to search and page through. Changing them goes through Better Auth. */
export const memberController = new Elysia({ prefix: "/organization/members", name: "member-controller" })
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function listOrganizationMembers({ principal, query }) {
      return listMembers(principal, {
        q: query.q?.trim() || undefined,
        role: query.role,
        sort: query.sort ?? "role",
        page: query.page ?? 1,
        limit: query.limit ?? 25,
      });
    },
    {
      detail: operation("Organization", "List members", {
        description:
          "The organization's people, a page at a time. Search names and email addresses with `q`, filter by `role`, order with `sort`. Owners, admins and API keys also see who uses two-factor sign-in and who is limited to which folders.",
      }),
      query: MemberListQuery,
      response: { 200: MemberListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );
