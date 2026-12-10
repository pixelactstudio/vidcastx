import type { Auth } from "@vidcastx/auth";
import {
  inferAdditionalFields,
  inferOrgAdditionalFields,
  organizationClient,
  twoFactorClient,
} from "better-auth/client/plugins";
import { adminAc, defaultAc, memberAc, ownerAc } from "better-auth/plugins/organization/access";
import { createAuthClient } from "better-auth/react";

import { env } from "#app/env";

/**
 * The organization roles, as the API defines them (`packages/auth/src/roles.ts`): the client needs them
 * to invite a viewer or make someone one. A viewer may do nothing in the organization routes.
 */
const roles = {
  owner: ownerAc,
  admin: adminAc,
  member: memberAc,
  viewer: defaultAc.newRole({ organization: [], member: [], invitation: [], team: [], ac: ["read"] }),
};

export const auth = createAuthClient({
  baseURL: env.VITE_API_URL,
  plugins: [
    organizationClient({
      ac: defaultAc,
      roles,
      schema: inferOrgAdditionalFields<Auth>(),
    }),
    // Sign-in answers `twoFactorRedirect` for an account with two-factor on; the sign-in form handles it.
    twoFactorClient(),
    inferAdditionalFields<Auth>(),
  ],
});
