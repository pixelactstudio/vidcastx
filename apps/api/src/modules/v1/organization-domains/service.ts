import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";

import { and, asc, eq, isNotNull, ne } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationDomains } from "@vidcastx/database/schema/access-schema";

type OrganizationDomain = typeof organizationDomains.$inferSelect;
type AutoJoinRole = OrganizationDomain["autoJoinRole"];

const DOMAIN = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const TXT_PREFIX = "vidcastx-verification=";
/** DNS answers meaning "no such record", as opposed to a resolver failure. */
const NO_RECORD_CODES = new Set(["ENOTFOUND", "ENODATA", "ENOTIMP", "EREFUSED", "ESERVFAIL", "ENONAME"]);

export const DOMAIN_TAKEN = "Another organization on this server has already verified this domain";

/** Lower case, no leading `@` or trailing dot. */
export function normalizeDomain(raw: string): string | null {
  const domain = raw.trim().toLowerCase().replace(/^@/, "").replace(/\.$/, "");
  return DOMAIN.test(domain) ? domain : null;
}

export function presentDomain(row: OrganizationDomain) {
  return {
    id: row.id,
    domain: row.domain,
    verified: row.verifiedAt !== null,
    verifiedAt: row.verifiedAt,
    autoJoinRole: row.autoJoinRole,
    verificationRecord: { type: "TXT" as const, name: row.domain, value: `${TXT_PREFIX}${row.verificationToken}` },
    createdAt: row.createdAt,
  };
}

function hasDnsCode(error: unknown): error is Error & { code: string } {
  return error instanceof Error && "code" in error && typeof error.code === "string";
}

/** The TXT strings at `domain`; empty when there are none. Resolver outages are thrown. */
async function txtRecords(domain: string): Promise<string[]> {
  try {
    const records = await resolveTxt(domain);
    return records.map((chunks) => chunks.join(""));
  } catch (error) {
    if (hasDnsCode(error) && NO_RECORD_CODES.has(error.code)) return [];
    throw error;
  }
}

async function takenElsewhere(orgId: string, domain: string): Promise<boolean> {
  const [row] = await db
    .select({ id: organizationDomains.id })
    .from(organizationDomains)
    .where(
      and(
        eq(organizationDomains.domain, domain),
        ne(organizationDomains.orgId, orgId),
        isNotNull(organizationDomains.verifiedAt),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** An action's outcome; `Code` lists the statuses it can fail with, so each route declares exactly those. */
export type DomainResult<Code extends 400 | 404 | 409 = 400 | 404 | 409> =
  | { ok: true; domain: OrganizationDomain }
  | { ok: false; code: Code; error: string };

export const OrganizationDomainService = {
  async list(orgId: string): Promise<OrganizationDomain[]> {
    return db
      .select()
      .from(organizationDomains)
      .where(eq(organizationDomains.orgId, orgId))
      .orderBy(asc(organizationDomains.domain));
  },

  async get(orgId: string, id: string): Promise<OrganizationDomain | undefined> {
    const [row] = await db
      .select()
      .from(organizationDomains)
      .where(and(eq(organizationDomains.orgId, orgId), eq(organizationDomains.id, id)))
      .limit(1);
    return row;
  },

  /** Claim a domain. It does nothing until it is verified. */
  async add(
    orgId: string,
    raw: string,
    autoJoinRole: AutoJoinRole,
    createdBy: string | null,
  ): Promise<DomainResult<400 | 409>> {
    const domain = normalizeDomain(raw);
    if (!domain) return { ok: false, code: 400, error: "Enter a domain such as example.com" };
    if (await takenElsewhere(orgId, domain)) return { ok: false, code: 409, error: DOMAIN_TAKEN };
    const [row] = await db
      .insert(organizationDomains)
      .values({ orgId, domain, autoJoinRole, createdBy, verificationToken: randomBytes(16).toString("hex") })
      .onConflictDoNothing()
      .returning();
    return row
      ? { ok: true, domain: row }
      : { ok: false, code: 409, error: "This organization already added that domain" };
  },

  /**
   * Check the domain's TXT record and mark it verified when it holds the
   * token. An instance administrator can skip the DNS check (`trusted`).
   */
  async verify(orgId: string, id: string, options: { trusted?: boolean } = {}): Promise<DomainResult> {
    const row = await OrganizationDomainService.get(orgId, id);
    if (!row) return { ok: false, code: 404, error: "Domain not found" };
    if (row.verifiedAt) return { ok: true, domain: row };
    if (await takenElsewhere(orgId, row.domain)) return { ok: false, code: 409, error: DOMAIN_TAKEN };
    if (!options.trusted) {
      const expected = `${TXT_PREFIX}${row.verificationToken}`;
      const records = await txtRecords(row.domain);
      if (!records.includes(expected)) {
        return {
          ok: false,
          code: 400,
          error: `No TXT record "${expected}" on ${row.domain} yet. DNS changes can take a while to show.`,
        };
      }
    }
    const [updated] = await db
      .update(organizationDomains)
      .set({ verifiedAt: new Date() })
      .where(eq(organizationDomains.id, row.id))
      .returning();
    return updated ? { ok: true, domain: updated } : { ok: false, code: 404, error: "Domain not found" };
  },

  async setAutoJoinRole(orgId: string, id: string, autoJoinRole: AutoJoinRole) {
    const [row] = await db
      .update(organizationDomains)
      .set({ autoJoinRole })
      .where(and(eq(organizationDomains.orgId, orgId), eq(organizationDomains.id, id)))
      .returning();
    return row;
  },

  async remove(orgId: string, id: string) {
    const [row] = await db
      .delete(organizationDomains)
      .where(and(eq(organizationDomains.orgId, orgId), eq(organizationDomains.id, id)))
      .returning();
    return row;
  },
};
