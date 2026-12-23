/**
 * @vidcastx/auth — Framework-agnostic Better Auth factory.
 *
 * This package holds the SHAPE of our auth configuration: the adapter wiring,
 * session/org hooks, social providers, plugins, etc. It reads no environment
 * variables. Consumer apps (e.g. `apps/api`) call `initAuth({...})` with their
 * own env values — see `apps/api/src/auth/server.ts`.
 *
 * This separation lets us:
 * - Reuse the exact same auth config across multiple runtimes
 * - Generate the Drizzle auth schema via the Better Auth CLI using dummy
 *   values in `script/auth-cli.ts` without touching production env
 * - Keep server-only secrets out of the package boundary
 */

import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, captcha, customSession, haveIBeenPwned, openAPI, organization, twoFactor } from "better-auth/plugins";

import { and, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import {
  member as memberTable,
  organization as organizationTable,
  user as userTable,
} from "@vidcastx/database/schema/auth-schema";
import { requestRedis } from "@vidcastx/redis";

import type { EmailBranding, MailSender } from "./email";
import type { SignInPolicy } from "./sign-in-policy";
import type { SignUpMode } from "./sign-up-policy";
import { personLabel, recordAuditEvent } from "./audit";
import { auditPlugin, rememberPreviousRole } from "./audit-hooks";
import { joinOrganizationsByDomain } from "./auto-join";
import { createAuthEmails, EMAIL_LINK_TTL_SECONDS } from "./email";
import { assertInvitableFolders, limitToInvitedFolders } from "./invitation-folders";
import { assertOrganizationLive, cancelExpiredInvitations } from "./organization-guards";
import { organizationAccess } from "./roles";
import { previousEmail, sendNotice, signedOutOtherSessions } from "./security-notices";
import { emailDomainAllowed } from "./sign-in-policy";
import { hasLiveInvitation, mayCreateOrganization, maySignUp } from "./sign-up-policy";
import { isPastGracePeriod, purgeDate, SOFT_DELETE_GRACE_DAYS } from "./soft-delete";
import { organizationsOnlyOwnedBy } from "./sole-owner";

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

/** Better Auth's captcha plugin for the configured provider. */
function captchaPlugin(settings: NonNullable<InitAuthOptions["captcha"]>) {
  const { secretKey, siteVerifyURLOverride } = settings;
  return settings.provider === "turnstile"
    ? captcha({ provider: "cloudflare-turnstile", secretKey, siteVerifyURLOverride })
    : captcha({ provider: "hcaptcha", secretKey, siteVerifyURLOverride });
}

/**
 * The captcha check, which lets every request through when no captcha is
 * configured. It is always in the plugin list: Better Auth infers the
 * organization types from that list only while it is a fixed tuple, which a
 * conditional entry would turn into an array.
 */
function captchaCheck(settings: InitAuthOptions["captcha"]) {
  const plugin = settings ? captchaPlugin(settings) : undefined;
  return {
    id: "vidcastx-captcha",
    onRequest: async (request, context) => plugin?.onRequest(request, context),
  } satisfies BetterAuthPlugin;
}

function authNotInitialised(): Promise<void> {
  return Promise.reject(new Error("Better Auth is not initialised yet"));
}

// -----------------------------------------------------------------------------
// Public options
// -----------------------------------------------------------------------------

/** The longest password accepted. The web app's forms use the same limit. */
const MAX_PASSWORD_LENGTH = 128;

/**
 * Runtime configuration for `initAuth`. All values come from the consumer
 * app's validated environment; only the OAuth credentials are optional. If the consumer
 * wants different values per environment, they compose them at the call site.
 */
export interface InitAuthOptions {
  /** Base URL the auth handler is mounted on (the API origin). */
  baseURL: string;
  /** Secret used to sign sessions, CSRF tokens, and email-verification URLs. */
  secret: string;
  /**
   * Origins allowed to initiate OAuth flows and to be targeted by post-auth
   * redirects. Typically includes the frontend origin(s). Missing origins
   * fail CSRF checks and callback redirects silently — keep this accurate.
   */
  trustedOrigins: string[];
  /** GitHub OAuth app credentials (Developer settings → OAuth apps). The provider is on only when both are set. */
  githubClientId?: string | undefined;
  githubClientSecret?: string | undefined;
  /** Discord OAuth app credentials (Developer portal → Applications → OAuth2). The provider is on only when both are set. */
  discordClientId?: string | undefined;
  discordClientSecret?: string | undefined;
  /** Google OAuth client credentials (Google Cloud console → APIs & Services → Credentials). The provider is on only when both are set. */
  googleClientId?: string | undefined;
  googleClientSecret?: string | undefined;
  /** The header naming the client's ISO country, written by the server itself; kept on each new session. */
  clientCountryHeader?: string | undefined;
  /**
   * The request header that carries the client's address, written by the
   * consumer from the socket or its trusted proxy. Better Auth keys sign-in
   * rate limits on it and ignores `X-Forwarded-For`, which a client can forge.
   */
  clientIpHeader?: string | undefined;
  /**
   * Refuse new passwords found in the Have I Been Pwned corpus (sign-up,
   * change and reset). Only the first five characters of the password's
   * SHA-1 leave the server. Off by default, for installs without internet.
   */
  passwordBreachCheck?: boolean | undefined;
  /**
   * How long a session lasts without being used, in seconds (Better Auth's
   * default: 7 days). Each use after `sessionUpdateAgeSeconds` pushes the
   * expiry this far out again.
   */
  sessionMaxAgeSeconds?: number | undefined;
  /** How often a used session's expiry is pushed out, in seconds (default: 1 day). */
  sessionUpdateAgeSeconds?: number | undefined;
  /** Rate limit the auth routes. Defaults to on in production only (Better Auth's default). */
  rateLimitEnabled?: boolean | undefined;
  /**
   * A captcha on sign-up, sign-in and password reset requests (the
   * `x-captcha-response` header). Off when undefined.
   */
  captcha?:
    | {
        provider: "turnstile" | "hcaptcha";
        secretKey: string;
        /** Tests point verification at a fake. */
        siteVerifyURLOverride?: string | undefined;
      }
    | undefined;
  /**
   * Who may create an account (`SIGN_UP_MODE`). `invite-only` admits the first
   * account and people with a live invitation; only owners create organizations.
   */
  signUpMode?: SignUpMode | undefined;
  /**
   * Password sign-in on or off, and the email domains new accounts may use
   * (`PASSWORD_SIGN_IN_ENABLED`, `SIGN_UP_ALLOWED_DOMAINS`). Default:
   * password sign-in on, any domain.
   */
  signInPolicy?: SignInPolicy | undefined;
  /**
   * Runs once an organization is scheduled for deletion, after the database
   * change: the consumer drops what it caches about the organization's content.
   */
  onOrganizationDeleted?: ((organizationId: string) => Promise<void>) | undefined;
  /**
   * Someone became a member of an organization: they accepted an invitation
   * or were added. The API emails the owners and admins (CFGO-11). Its
   * failures are its own to log; they never undo the membership.
   */
  onMemberJoined?: ((joined: { organizationId: string; userId: string }) => Promise<void>) | undefined;
  /** Transactional email: how it is delivered and whether sign-in waits for verification. */
  email: {
    /** Where emails go: the API's email queue, which delivers and retries in the background. */
    mailer: MailSender;
    /** Product name, logo and footer line of every email (`EMAIL_PRODUCT_NAME`, …). */
    branding?: EmailBranding | undefined;
    /** Origin of the web app (no trailing slash); invitation emails link to it. */
    appUrl: string;
    /** Block email/password sign-in until the address is verified. */
    verificationRequired: boolean;
  };
  /** Better Auth's own log (OAuth callbacks, rate limits, misconfiguration). Unset or `off`: silent. */
  logLevel?: "debug" | "info" | "warn" | "error" | "off" | undefined;
}

// -----------------------------------------------------------------------------
// Social providers
// -----------------------------------------------------------------------------

/** The OAuth providers whose id and secret are both configured; the rest stay off. */
export function socialProviders(
  options: Pick<
    InitAuthOptions,
    | "githubClientId"
    | "githubClientSecret"
    | "discordClientId"
    | "discordClientSecret"
    | "googleClientId"
    | "googleClientSecret"
  >,
) {
  const providers: NonNullable<BetterAuthOptions["socialProviders"]> = {};
  if (options.githubClientId && options.githubClientSecret) {
    providers.github = { clientId: options.githubClientId, clientSecret: options.githubClientSecret };
  }
  if (options.discordClientId && options.discordClientSecret) {
    providers.discord = { clientId: options.discordClientId, clientSecret: options.discordClientSecret };
  }
  if (options.googleClientId && options.googleClientSecret) {
    providers.google = { clientId: options.googleClientId, clientSecret: options.googleClientSecret };
  }
  return providers;
}

// -----------------------------------------------------------------------------
// Factory
// -----------------------------------------------------------------------------

/**
 * Build a fully-configured Better Auth instance.
 *
 * The returned object exposes:
 * - `auth.handler(request)` — mount this as your HTTP handler
 * - `auth.api.*` — server-side programmatic API (getSession, listSessions, …)
 * - `auth.$Infer` — type helpers for Session/Organization/etc.
 *
 * We build `authOptions` first (satisfying `BetterAuthOptions`), then wrap it
 * with `customSession` as an additional plugin. The two-step construction is
 * required because `customSession` takes the base options as an argument so it
 * can correctly infer the session shape.
 */
export function initAuth(options: InitAuthOptions) {
  const appName = "Vidcastx";
  const signUpMode = options.signUpMode ?? "open";
  const signInPolicy: SignInPolicy = options.signInPolicy ?? { passwordEnabled: true, allowedDomains: [] };
  const emails = createAuthEmails({
    mailer: options.email.mailer,
    appUrl: options.email.appUrl,
    branding: options.email.branding,
  });

  // Bound once the instance exists (the options below need it before it is built).
  let revokeUserSessions: (userId: string) => Promise<void> = authNotInitialised;

  const authOptions = {
    appName,
    baseURL: options.baseURL,
    secret: options.secret,

    // -------------------------------------------------------------------------
    // Persistence
    // -------------------------------------------------------------------------
    //
    // Primary store: Postgres via Drizzle. `drizzleAdapter` handles user,
    // session, account, verification, plus anything added by plugins (org,
    // member, invitation, team…).
    database: drizzleAdapter(db, {
      provider: "pg",
    }),

    // Secondary store: Redis. Better Auth uses this for hot-path reads
    // (session lookups, verification codes, rate-limit counters) so auth
    // doesn't hit Postgres on every request.
    secondaryStorage: {
      get: async (key) => {
        return requestRedis.get(key);
      },
      set: async (key, value, ttl) => {
        // `ttl` is in seconds. `"EX"` tells ioredis to apply it as a TTL.
        await (ttl ? requestRedis.set(key, value, "EX", ttl) : requestRedis.set(key, value));
      },
      delete: async (key) => {
        await requestRedis.del(key);
      },
      // Atomic read-and-delete (one-time tokens, verification codes).
      getAndDelete: async (key) => {
        return requestRedis.getdel(key);
      },
      // Atomic counter for rate limiting. `EXPIRE ... NX` (Redis >= 7) applies
      // the TTL only on creation so the window is fixed, and MULTI keeps both
      // commands in one atomic step.
      increment: async (key, ttl) => {
        const results = await requestRedis.multi().incr(key).expire(key, ttl, "NX").exec();
        const count = results?.[0]?.[1];
        if (typeof count !== "number") {
          throw new TypeError(`Redis INCR on "${key}" did not return a number`);
        }
        return count;
      },
    },

    // -------------------------------------------------------------------------
    // Auth methods
    // -------------------------------------------------------------------------

    // OAuth providers. Credentials come in via options so dev/prod/staging can
    // each supply their own.
    socialProviders: socialProviders(options),

    // Email + password flow. Whether sign-in waits for a verified address is
    // decided by the deployment (`EMAIL_VERIFICATION_REQUIRED`): self-hosters
    // without SMTP cannot receive the link, so it defaults to off for them.
    emailAndPassword: {
      // Off (`PASSWORD_SIGN_IN_ENABLED=false`): only the OAuth providers sign in.
      enabled: signInPolicy.passwordEnabled,
      requireEmailVerification: options.email.verificationRequired,
      minPasswordLength: 8,
      // NIST SP 800-63B: accept at least 64 characters, so passphrases and
      // password managers' defaults fit.
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      sendResetPassword: emails.sendResetPassword,
      resetPasswordTokenExpiresIn: EMAIL_LINK_TTL_SECONDS.resetPassword,
      // A reset usually means the old password may be known to someone else.
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => {
        await sendNotice("password changed", emails.sendPasswordChanged({ user }));
      },
    },

    // Email verification. `sendOnSignIn` re-sends the link when an unverified
    // user tries to sign in; the link signs them in once it is opened.
    emailVerification: {
      sendOnSignUp: options.email.verificationRequired,
      sendOnSignIn: options.email.verificationRequired,
      autoSignInAfterVerification: true,
      expiresIn: EMAIL_LINK_TTL_SECONDS.verification,
      sendVerificationEmail: emails.sendVerificationEmail,
    },

    // When someone signs in with a provider using the email of an existing
    // account, link the two only when both sides proved the address: the
    // provider says the email is verified and the local account is verified
    // (`requireLocalEmailVerified`, on by default). No provider is trusted by
    // name: a trusted provider skips the first check, so an attacker who
    // registers the victim's address unverified at that provider would be
    // linked to the victim's account.
    account: {
      // OAuth access and refresh tokens are stored encrypted with the auth
      // secret (DATA-11); tokens stored before this are still read as they are.
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        allowDifferentEmails: false,
      },
    },

    // -------------------------------------------------------------------------
    // User schema extensions
    // -------------------------------------------------------------------------
    //
    // Every field here is appended to Better Auth's base `user` table. These
    // are reflected in `packages/database/src/schema/auth-schema.ts` — if you
    // add/remove fields here, regenerate the schema via `pnpm --filter
    // @vidcastx/auth generate` (or mirror them by hand).
    user: {
      // People may move their account to another address. A verified account
      // gets a verification link at the new address and keeps the old one
      // until it is opened (Better Auth answers the same whether or not the
      // new address is taken). An unverified account, on a server that does
      // not verify, changes at once, as it signed up.
      changeEmail: {
        enabled: true,
        updateEmailWithoutVerification: !options.email.verificationRequired,
      },
      additionalFields: {
        firstName: { type: "string", required: false },
        lastName: { type: "string", required: false },
        // Set when the user requests account deletion. Non-null = scheduled
        // for purge; enforced in the session create hook so a soft-deleted
        // user can never establish a new session.
        deletedAt: { type: "date", required: false, input: false },
        // Tracks the org the user was last active in. Used to bootstrap a
        // session's `activeOrganizationId` without the client having to
        // explicitly pick an org on every sign-in.
        lastActiveOrganizationId: {
          type: "string",
          required: false,
          input: false,
          references: {
            model: "organization",
            field: "id",
            // If the org is hard-deleted the reference is nulled rather than
            // cascading a session wipe. Soft-deleted orgs are filtered out
            // by the session hooks before they reach this FK.
            onDelete: "set null",
          },
        },
      },

      // We don't actually hard-delete the row. Instead, schedule a purge
      // SOFT_DELETE_GRACE_DAYS later (the API's purge job) and abort the delete by throwing an
      // APIError with an "OK" status — Better Auth propagates the message to
      // the caller without treating it as a server error.
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          // 0. The only owner of an organization must hand it over or delete
          //    it first: nobody else could ever promote an owner again.
          const stranded = await organizationsOnlyOwnedBy(user.id);
          if (stranded.length > 0) {
            throw new APIError("BAD_REQUEST", {
              code: "SOLE_OWNER",
              message: `You are the only owner of ${stranded.join(", ")}. Make someone else an owner or delete the organization first.`,
            });
          }

          // 1. Mark the user as deleted (but keep the row).
          const deletedAt = new Date();
          await db.update(userTable).set({ deletedAt }).where(eq(userTable.id, user.id));

          // 2. Invalidate every active session for this user immediately so
          //    they can't keep using the account during the grace period.
          //    Through Better-Auth, not the table: sessions are read from
          //    Redis first, so deleting only the Postgres rows would leave
          //    them valid until their cache entry expires.
          await revokeUserSessions(user.id);

          // 3. Tell the owner of the address, in case it was not them.
          await sendNotice(
            "account deletion",
            emails.sendAccountDeletionScheduled({ user, deleteAt: purgeDate(deletedAt) }),
          );

          // 4. Block the hard delete and surface a friendly message.
          throw new APIError("OK", {
            message: `Account scheduled for deletion in ${SOFT_DELETE_GRACE_DAYS} days.`,
          });
        },
      },
    },

    // -------------------------------------------------------------------------
    // Database hooks
    // -------------------------------------------------------------------------
    //
    // These run around Better Auth's own writes. We use them to:
    //   - Enforce soft-delete invariants on session creation
    //   - Keep `activeOrganizationId` coherent with `lastActiveOrganizationId`
    //     without the client having to manage it
    databaseHooks: {
      user: {
        create: {
          /** Every way of creating an account (email, OAuth) passes here, so the sign-up mode holds for all. */
          before: async (newUser) => {
            if (!(await maySignUp(signUpMode, newUser.email))) {
              throw new APIError("FORBIDDEN", {
                code: "SIGN_UP_INVITE_ONLY",
                message: "Sign-up on this server is by invitation only. Use the link in your invitation email.",
              });
            }
            // An invitation lets an address outside the allowed domains in: someone chose to invite it.
            if (
              !emailDomainAllowed(signInPolicy, newUser.email) &&
              !(await hasLiveInvitation(newUser.email, new Date()))
            ) {
              throw new APIError("FORBIDDEN", {
                code: "SIGN_UP_DOMAIN_NOT_ALLOWED",
                message:
                  "Sign-up on this server is limited to some email domains. Use your work address or ask for an invitation.",
              });
            }
            return { data: newUser };
          },
          /** An address a provider already verified joins the organizations that claimed its domain. */
          after: async (created) => {
            await joinOrganizationsByDomain(created);
          },
        },
        update: {
          /** Every way of changing the address ends here; the previous one hears about it. */
          after: async (updated, context) => {
            // Opening the verification link proves the address: join the organizations that claimed its domain.
            if (context?.path === "/verify-email") await joinOrganizationsByDomain(updated);
            const previous = previousEmail(updated, {
              path: context?.path,
              query: context?.query,
              sessionUser: context?.context.session?.user ?? null,
            });
            if (previous === null) return;
            await sendNotice(
              "email changed",
              emails.sendEmailChanged({ user: { email: previous, name: updated.name }, newEmail: updated.email }),
            );
          },
        },
      },
      account: {
        update: {
          /** A signed-in password change; a reset has `onPasswordReset`. */
          after: async (_account, context) => {
            if (context?.path !== "/change-password") return;
            const user = context.context.session?.user;
            if (!user) return;
            const otherSessionsSignedOut = signedOutOtherSessions(context.body);
            await sendNotice("password changed", emails.sendPasswordChanged({ user, otherSessionsSignedOut }));
          },
        },
      },
      session: {
        create: {
          /**
           * Runs BEFORE a session row is inserted. Decides what
           * `activeOrganizationId` the new session should start with:
           *
           *   1. Refuse if the user is missing or soft-deleted.
           *   2. Use `user.lastActiveOrganizationId` if it points to a live org.
           *   3. Otherwise fall back to the user's oldest non-deleted org.
           *   4. If they're in zero orgs, let the session through WITHOUT an
           *      active org so the frontend can redirect to onboarding.
           */
          before: async (session, context) => {
            const countryHeader = options.clientCountryHeader;
            const country = countryHeader ? (context?.headers?.get(countryHeader) ?? null) : null;

            const [userData] = await db.select().from(userTable).where(eq(userTable.id, session.userId)).limit(1);

            if (!userData) {
              throw new APIError("UNAUTHORIZED", {
                message: "User not found",
              });
            }

            if (userData.deletedAt) {
              // Signing in during the grace period cancels the deletion.
              if (isPastGracePeriod(userData.deletedAt, new Date())) {
                throw new APIError("FORBIDDEN", {
                  message: "Account disabled or scheduled for deletion",
                });
              }
              await db.update(userTable).set({ deletedAt: null }).where(eq(userTable.id, userData.id));
            }

            let activeOrganizationId = userData.lastActiveOrganizationId;

            // Verify the last-active org still exists and isn't soft-deleted.
            // A user might have been removed from the org, or the org might
            // have been scheduled for deletion since they last used it.
            if (activeOrganizationId) {
              const [isValidOrg] = await db
                .select({ id: organizationTable.id })
                .from(organizationTable)
                .where(and(eq(organizationTable.id, activeOrganizationId), isNull(organizationTable.deletedAt)))
                .limit(1);

              if (!isValidOrg) {
                activeOrganizationId = null;
              }
            }

            // Fallback: pick the oldest org this user belongs to that's still
            // live. Oldest-first is deterministic and avoids surprising the
            // user by jumping them into whatever org loaded first.
            if (!activeOrganizationId) {
              const [fallbackOrganization] = await db
                .select({ id: organizationTable.id })
                .from(organizationTable)
                .innerJoin(memberTable, eq(memberTable.organizationId, organizationTable.id))
                .where(and(eq(memberTable.userId, session.userId), isNull(organizationTable.deletedAt)))
                .orderBy(organizationTable.createdAt)
                .limit(1);

              if (!fallbackOrganization) {
                // No orgs — return the session WITHOUT activeOrganizationId so
                // the router can route them to /onboarding.
                return {
                  data: {
                    ...session,
                    country,
                  },
                };
              }

              activeOrganizationId = fallbackOrganization.id;
            }

            return {
              data: {
                ...session,
                country,
                activeOrganizationId,
              },
            };
          },

          /**
           * Runs AFTER the session row is inserted. Writes the chosen
           * `activeOrganizationId` back to the user as `lastActiveOrganizationId`
           * so the next sign-in on a different device starts in the same org.
           */
          after: async (session) => {
            // `activeOrganizationId` isn't in Better Auth's base Session type;
            // our `before` hook may add it. Narrow with an intersection.
            const typedSession = session as typeof session & {
              activeOrganizationId?: string | null;
            };

            if (typedSession.activeOrganizationId) {
              const [user] = await db
                .select({
                  lastActiveOrganizationId: userTable.lastActiveOrganizationId,
                })
                .from(userTable)
                .where(eq(userTable.id, session.userId))
                .limit(1);

              // Avoid an unnecessary write if nothing would change.
              if (user && user.lastActiveOrganizationId !== typedSession.activeOrganizationId) {
                await db
                  .update(userTable)
                  .set({
                    lastActiveOrganizationId: typedSession.activeOrganizationId,
                  })
                  .where(eq(userTable.id, session.userId));
              }
            }
          },
        },

        update: {
          /**
           * Runs when the session is updated (e.g. the user calls
           * `auth.organization.setActive(newOrgId)`). Two guards:
           *
           *   1. Refuse to switch INTO a soft-deleted org.
           *   2. Refuse any update if the session's user is soft-deleted — we
           *      don't want a disabled account continuing to mutate state.
           */
          before: async (updates, ctx) => {
            const typedUpdates = updates as typeof updates & {
              activeOrganizationId?: string | null;
            };

            if (typedUpdates.activeOrganizationId) {
              const [orgData] = await db
                .select({ deletedAt: organizationTable.deletedAt })
                .from(organizationTable)
                .where(eq(organizationTable.id, typedUpdates.activeOrganizationId))
                .limit(1);

              if (orgData?.deletedAt) {
                throw new APIError("FORBIDDEN", {
                  message: "Cannot switch to an organization scheduled for deletion",
                });
              }
            }

            if (ctx?.context.session?.user.id) {
              const [userData] = await db
                .select({ deletedAt: userTable.deletedAt })
                .from(userTable)
                .where(eq(userTable.id, ctx.context.session.user.id))
                .limit(1);

              if (userData?.deletedAt) {
                throw new APIError("FORBIDDEN", {
                  message: "Account disabled",
                });
              }
            }

            return { data: updates };
          },
          /**
           * Mirror the new `activeOrganizationId` back to `lastActiveOrganizationId`
           * so the user stays in their most-recently-picked org on next sign-in.
           */
          after: async (session) => {
            const typedSession = session as typeof session & {
              activeOrganizationId?: string | null;
            };

            if (typedSession.activeOrganizationId) {
              await db
                .update(userTable)
                .set({
                  lastActiveOrganizationId: typedSession.activeOrganizationId,
                })
                .where(eq(userTable.id, session.userId));
            }
          },
        },
      },
    },

    // -------------------------------------------------------------------------
    // Session storage
    // -------------------------------------------------------------------------
    //
    // Keep sessions in Postgres alongside Redis. `preserveSessionInDatabase`
    // means sessions aren't deleted when the user signs out — they're just
    // marked. Useful for audit logs and "sign out of all devices" UIs.
    session: {
      storeSessionInDatabase: true,
      additionalFields: { country: { type: "string", required: false, input: false } },
      preserveSessionInDatabase: true,
      ...(options.sessionMaxAgeSeconds === undefined ? {} : { expiresIn: options.sessionMaxAgeSeconds }),
      ...(options.sessionUpdateAgeSeconds === undefined ? {} : { updateAge: options.sessionUpdateAgeSeconds }),
    },

    // -------------------------------------------------------------------------
    // Logging
    // -------------------------------------------------------------------------
    //
    // Silent unless the consumer passes a level (the API derives it from LOG_LEVEL), such as warnings
    // about a request whose client address could not be resolved. The mailer logs on its own.
    logger: {
      disabled: (options.logLevel ?? "off") === "off",
      disableColors: true,
      level: options.logLevel === "off" ? "error" : (options.logLevel ?? "warn"),
      log: (level, message, ...args: unknown[]) => {
        if (level === "error") console.error(`[auth] ${message}`, ...args);
        else console.warn(`[auth] [${level}] ${message}`, ...args);
      },
    },

    trustedOrigins: options.trustedOrigins,

    // -------------------------------------------------------------------------
    // Plugins
    // -------------------------------------------------------------------------
    plugins: [
      // Mounts /api/auth/reference JSON that openapi can merge into our docs.
      openAPI(),

      // Sign-up, sign-in and password reset need a solved captcha when one is configured.
      captchaCheck(options.captcha),

      // New passwords found in Have I Been Pwned are refused when asked for.
      // Always listed, switched by `enabled`, to keep the list a fixed tuple.
      // TOTP two-factor sign-in with backup codes (DATA-09). People who sign in
      // only with OAuth have no password, so they may turn it on without one.
      twoFactor({
        issuer: options.email.branding?.productName ?? appName,
        allowPasswordless: true,
      }),

      // Bans (a banned account cannot sign in) and the instance role column.
      // Nobody holds Better Auth's `admin` role: instance administrators are
      // named by INSTANCE_ADMIN_EMAILS and act through the API's /v1/admin.
      admin({
        defaultRole: "user",
        adminRoles: ["admin"],
        bannedUserMessage: "This account is suspended. Contact the server's administrator.",
      }),

      // Who changed members, invitations and the organization (MKT-15).
      auditPlugin(options.clientIpHeader),

      haveIBeenPwned({
        enabled: options.passwordBreachCheck ?? false,
        customPasswordCompromisedMessage: "This password appears in a data breach. Choose another.",
      }),

      // Adds organizations, members, invitations, and teams. Our extensions:
      //   - `organization.deletedAt` column (for soft delete)
      //   - `beforeDeleteOrganization` hook wired into the soft-delete pattern
      organization({
        allowUserToCreateOrganization: async (user) => mayCreateOrganization(signUpMode, user.id),
        // owner, admin, member and viewer (MKT-16).
        ...organizationAccess,
        invitationExpiresIn: EMAIL_LINK_TTL_SECONDS.invitation,
        // With verification on, only a verified owner of the address may
        // accept or decline. With it off (no SMTP), the invitation ID in the
        // link is the proof: it is random, Better Auth never lists it to an
        // unverified account, and only the inviter sees it.
        requireEmailVerificationOnInvitation: options.email.verificationRequired,
        sendInvitationEmail: emails.sendInvitationEmail,
        schema: {
          organization: {
            additionalFields: {
              deletedAt: { type: "date", required: false, input: false },
            },
          },
          invitation: {
            additionalFields: {
              folderIds: { type: "string", required: false },
            },
          },
        },
        organizationHooks: {
          // An organization being deleted takes no new people and no edits
          // during its grace period.
          beforeCreateInvitation: async ({ invitation: created }) => {
            await assertOrganizationLive(created.organizationId);
            const folderIds: unknown = "folderIds" in created ? created.folderIds : undefined;
            await assertInvitableFolders(created.organizationId, created.role, folderIds);
            await cancelExpiredInvitations(created.organizationId, created.email);
          },
          beforeAcceptInvitation: async ({ organization: org }) => {
            await assertOrganizationLive(org.id);
          },
          beforeAddMember: async ({ organization: org }) => {
            await assertOrganizationLive(org.id);
          },
          afterAcceptInvitation: async ({ invitation: accepted, member: joined }) => {
            await limitToInvitedFolders(accepted.id, joined);
            await options.onMemberJoined?.({ organizationId: joined.organizationId, userId: joined.userId });
          },
          afterAddMember: async ({ member: joined }) => {
            await options.onMemberJoined?.({ organizationId: joined.organizationId, userId: joined.userId });
          },
          beforeUpdateMemberRole: async ({ organization: org }) => {
            await assertOrganizationLive(org.id);
          },
          afterUpdateMemberRole: async ({ member: updated, previousRole, user, organization: org }) => {
            rememberPreviousRole(updated.id, previousRole);
            if (updated.role === previousRole) return;
            await sendNotice(
              "role changed",
              emails.sendRoleChanged({ user, organizationName: org.name, role: updated.role }),
            );
          },
          beforeUpdateOrganization: async ({ member: actor }) => {
            await assertOrganizationLive(actor.organizationId);
          },
          /**
           * Mirror of `user.deleteUser.beforeDelete`: schedule a purge and
           * throw "OK" to abort the hard delete. All sessions in/around this
           * org keep working during the grace period — the session update
           * hook above will refuse to switch *into* a deleted org, which is
           * the only behavior change users should observe.
           */
          beforeDeleteOrganization: async ({ organization: org, user }) => {
            await db.update(organizationTable).set({ deletedAt: new Date() }).where(eq(organizationTable.id, org.id));
            await recordAuditEvent({
              orgId: org.id,
              actor: { type: "user", userId: user.id, label: personLabel(user) },
              action: "organization.deleted",
              targetType: "organization",
              targetId: org.id,
              targetLabel: org.name,
            });
            await options.onOrganizationDeleted?.(org.id);

            throw new APIError("OK", {
              message: `Organization scheduled for deletion in ${SOFT_DELETE_GRACE_DAYS} days.`,
            });
          },
        },
      }),
    ],

    // Native DB joins for the Drizzle adapter; we rely on them in a few
    // queries above (innerJoin on member/organization).
    advanced: {
      database: {
        joins: true,
      },
      ...(options.clientIpHeader ? { ipAddress: { ipAddressHeaders: [options.clientIpHeader] } } : {}),
    },

    // Sign-in and sign-up: 3 attempts per 10 seconds per client address
    // (Better Auth's rules), counted in Redis so every API process shares them.
    rateLimit: {
      ...(options.rateLimitEnabled === undefined ? {} : { enabled: options.rateLimitEnabled }),
      storage: "secondary-storage",
    },
  } satisfies BetterAuthOptions;

  // ---------------------------------------------------------------------------
  // customSession — extends the session payload with derived fields
  // ---------------------------------------------------------------------------
  //
  // `customSession` wraps the normal session response. We use it to attach
  // `hasOrganization` to the user so the frontend can decide at render time
  // whether to route to /dashboard or /onboarding without a follow-up query.
  //
  // It MUST be the last step (applied on top of `authOptions`) so the types
  // for `user` and `session` reflect every preceding plugin and extension.
  const instance = betterAuth({
    ...authOptions,

    plugins: [
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- plugins is always defined per BetterAuth types, but kept defensive
      ...(authOptions.plugins ?? []),

      customSession(async ({ user, session }) => {
        // Does this user belong to any non-soft-deleted org?
        const [membership] = await db
          .select({ id: memberTable.id })
          .from(memberTable)
          .innerJoin(organizationTable, eq(memberTable.organizationId, organizationTable.id))
          .where(and(eq(memberTable.userId, user.id), isNull(organizationTable.deletedAt)))
          .limit(1);

        return {
          user: {
            ...user,
            hasOrganization: !!membership,
          },
          session,
        };
      }, authOptions),
    ],
  });

  revokeUserSessions = async (userId) => {
    const context = await instance.$context;
    await context.internalAdapter.deleteUserSessions(userId);
  };

  return instance;
}

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export { softDeletePurgeCutoff } from "./soft-delete";
export type { SignUpMode } from "./sign-up-policy";
export type { SignInPolicy } from "./sign-in-policy";
export { emailDomain, normalizeDomains } from "./sign-in-policy";
export type { OrganizationRole } from "./roles";
export { ORGANIZATION_ROLES } from "./roles";
export { joinOrganizationsByDomain } from "./auto-join";
export { organizationsOnlyOwnedBy } from "./sole-owner";
export { SIGN_UP_MODES } from "./sign-up-policy";
//
// Derived from the factory return type so they always reflect the real
// plugin set. Frontend code imports these (with `import type`) to talk to the
// auth client without pulling any runtime code into the bundle.

export type Auth = ReturnType<typeof initAuth>;
export type Session = Auth["$Infer"]["Session"];
export type ActiveOrganization = Auth["$Infer"]["ActiveOrganization"];
export type Invitation = Auth["$Infer"]["Invitation"];
export type Member = Auth["$Infer"]["Member"];
export type Organization = Auth["$Infer"]["Organization"];
export type Team = Auth["$Infer"]["Team"];
export type TeamMember = Auth["$Infer"]["TeamMember"];
