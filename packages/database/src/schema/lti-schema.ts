import { index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization } from "./auth-schema";

/**
 * A learning platform (Canvas, Moodle, Blackboard, D2L…) registered with an
 * organization as an LTI 1.3 tool (MKT-26). The platform's values come from
 * its developer key or tool registration; the tool's key pair is made here.
 */
export const ltiPlatforms = pgTable(
  "lti_platform",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("ltp")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The platform's issuer (`iss`), such as `https://canvas.instructure.com`. */
    issuer: text("issuer").notNull(),
    /** The client ID the platform gave this tool. */
    clientId: text("client_id").notNull(),
    /** The one deployment allowed; null allows every deployment of the client. */
    deploymentId: text("deployment_id"),
    /** Where the OIDC login goes on to: the platform's authentication request URL. */
    authLoginUrl: text("auth_login_url").notNull(),
    /** The platform's public keys, which sign its launches. */
    jwksUrl: text("jwks_url").notNull(),
    /** The tool's public key for this platform, a JWK as JSON. */
    toolPublicKey: text("tool_public_key").notNull(),
    /** The tool's private key, a JWK as JSON, encrypted with DATA_ENCRYPTION_KEY when it is set. */
    toolPrivateKey: text("tool_private_key").notNull(),
    /** The last verified launch from the platform, written at most once every few minutes. */
    lastLaunchAt: timestamp("last_launch_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("lti_platform_issuer_clientId_uidx").on(table.issuer, table.clientId),
    index("lti_platform_orgId_idx").on(table.orgId),
  ],
);
