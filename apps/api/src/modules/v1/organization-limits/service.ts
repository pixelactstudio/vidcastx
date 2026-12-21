import { env } from "@server/env";
import { liveSettings } from "@server/live/settings";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { organizationLimits } from "@vidcastx/database/schema/organization-limits-schema";

import { uploadSettings } from "../videos/upload-limits";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Where the limits are read: the shared pool, or a transaction the caller is in. */
type Executor = typeof db | Transaction;

export type OrganizationLimitsRow = typeof organizationLimits.$inferSelect;

/** The media limits one organization works under. */
export interface OrgLimits {
  maxConcurrentTranscodes: number;
  maxLiveStreams: number;
  liveDvrMaxSeconds: number;
  maxSimulcastTargets: number;
  maxUploadBytes: number;
  /** Storage quota in bytes (MKT-20); 0: none. */
  maxStorageBytes: number;
  /** Minutes transcoded per calendar month (UTC); 0: none. */
  maxEncodedMinutesPerMonth: number;
  /** Hours of live streaming per calendar month (UTC); 0: none. */
  maxLiveHoursPerMonth: number;
}

/** An organization's overrides: null uses the instance's value. */
export type LimitOverrides = { [K in keyof OrgLimits]: number | null };

export const NO_OVERRIDES: LimitOverrides = {
  maxConcurrentTranscodes: null,
  maxLiveStreams: null,
  liveDvrMaxSeconds: null,
  maxSimulcastTargets: null,
  maxUploadBytes: null,
  maxStorageBytes: null,
  maxEncodedMinutesPerMonth: null,
  maxLiveHoursPerMonth: null,
};

/**
 * Runtime instance limits. Mutable so tests can lower one; production reads
 * them from the environment (the live and upload ones through their own settings).
 */
export const instanceLimitSettings = {
  maxConcurrentTranscodes: env.MAX_TRANSCODES_PER_ORG,
  maxStorageBytes: env.STORAGE_QUOTA_BYTES_PER_ORG,
  maxEncodedMinutesPerMonth: env.ENCODING_QUOTA_MINUTES_PER_ORG,
  maxLiveHoursPerMonth: env.LIVE_QUOTA_HOURS_PER_ORG,
};

/** The install-wide limits (env vars), which an organization's null overrides fall back to. */
export function instanceLimits(): OrgLimits {
  return {
    maxConcurrentTranscodes: instanceLimitSettings.maxConcurrentTranscodes,
    maxLiveStreams: liveSettings.maxStreamsPerOrg,
    liveDvrMaxSeconds: liveSettings.dvrMaxSeconds,
    maxSimulcastTargets: liveSettings.maxSimulcastTargetsPerStream,
    maxUploadBytes: uploadSettings.maxBytes,
    maxStorageBytes: instanceLimitSettings.maxStorageBytes,
    maxEncodedMinutesPerMonth: instanceLimitSettings.maxEncodedMinutesPerMonth,
    maxLiveHoursPerMonth: instanceLimitSettings.maxLiveHoursPerMonth,
  };
}

/** The overrides a row holds (none without a row). */
export function overridesOf(row: OrganizationLimitsRow | undefined): LimitOverrides {
  if (!row) return NO_OVERRIDES;
  return {
    maxConcurrentTranscodes: row.maxConcurrentTranscodes,
    maxLiveStreams: row.maxLiveStreams,
    liveDvrMaxSeconds: row.liveDvrMaxSeconds,
    maxSimulcastTargets: row.maxSimulcastTargets,
    maxUploadBytes: row.maxUploadBytes,
    maxStorageBytes: row.maxStorageBytes,
    maxEncodedMinutesPerMonth: row.maxEncodedMinutesPerMonth,
    maxLiveHoursPerMonth: row.maxLiveHoursPerMonth,
  };
}

/** The limits overrides resolve to. Pure, so the fallbacks are testable without a database. */
export function effectiveLimits(overrides: LimitOverrides, instance: OrgLimits = instanceLimits()): OrgLimits {
  return {
    maxConcurrentTranscodes: overrides.maxConcurrentTranscodes ?? instance.maxConcurrentTranscodes,
    maxLiveStreams: overrides.maxLiveStreams ?? instance.maxLiveStreams,
    liveDvrMaxSeconds: overrides.liveDvrMaxSeconds ?? instance.liveDvrMaxSeconds,
    maxSimulcastTargets: overrides.maxSimulcastTargets ?? instance.maxSimulcastTargets,
    maxUploadBytes: overrides.maxUploadBytes ?? instance.maxUploadBytes,
    maxStorageBytes: overrides.maxStorageBytes ?? instance.maxStorageBytes,
    maxEncodedMinutesPerMonth: overrides.maxEncodedMinutesPerMonth ?? instance.maxEncodedMinutesPerMonth,
    maxLiveHoursPerMonth: overrides.maxLiveHoursPerMonth ?? instance.maxLiveHoursPerMonth,
  };
}

async function findRow(executor: Executor, orgId: string): Promise<OrganizationLimitsRow | undefined> {
  const [row] = await executor.select().from(organizationLimits).where(eq(organizationLimits.orgId, orgId)).limit(1);
  return row;
}

/** One organization's limits: its overrides, the instance's values elsewhere. Pass the transaction when in one. */
export async function resolveOrgLimits(orgId: string, executor: Executor = db): Promise<OrgLimits> {
  return effectiveLimits(overridesOf(await findRow(executor, orgId)));
}

export const OrganizationLimitsService = {
  /** The overrides and what they resolve to; null when the organization does not exist. */
  async get(orgId: string) {
    const [org] = await db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.id, orgId))
      .limit(1);
    if (!org) return null;
    const overrides = overridesOf(await findRow(db, orgId));
    return { orgId, overrides, effective: effectiveLimits(overrides), instance: instanceLimits() };
  },

  /** Set some overrides (null clears one). Null when the organization does not exist. */
  async update(orgId: string, patch: Partial<LimitOverrides>) {
    const current = await OrganizationLimitsService.get(orgId);
    if (!current) return null;
    if (Object.keys(patch).length === 0) return current;
    await db
      .insert(organizationLimits)
      .values({ orgId, ...patch })
      .onConflictDoUpdate({ target: organizationLimits.orgId, set: { ...patch, updatedAt: new Date() } });
    return OrganizationLimitsService.get(orgId);
  },
};
